// Seguimiento de manos con MediaPipe y conversión de gestos en toques.
// Archivos de MediaPipe incluidos en la app (ver scripts/setup.js)
const VERSION = '../vendor';
const MODEL = '../vendor/hand_landmarker.task';

const video = $('#video'), canvas = $('#overlay'), stage = $('#stage'), g = canvas.getContext('2d');
const tips = new Map();  // estado por dedo
const hands = new Map(); // estado de pellizco por mano

const targetAt = (x, y) => {
  const r = stage.getBoundingClientRect();
  return document.elementsFromPoint(r.left + x * r.width, r.top + y * r.height).find(el => el.hasAttribute('data-hit'));
};
const dist = (a, b) => Math.hypot((a.x - b.x) * canvas.width, (a.y - b.y) * canvas.height);

// Recibe los 21 puntos de cada mano (ya en espejo) y el tiempo en ms.
function onHands(list, sides, t) {
  g.clearRect(0, 0, canvas.width, canvas.height);
  const mode = $('#mode').value;
  const fingers = $('#fingers').value.split(',').map(Number);
  // Velocidad mínima hacia abajo (alturas de pantalla por segundo)
  const threshold = 1.7 - $('#sens').value * .15;
  const seen = new Set();

  list.forEach((lm, h) => {
    let id = sides[h] ?? h;
    if (seen.has(id)) id += '2';
    seen.add(id);
    const hand = hands.get(id) ?? { pinched: false, knob: null };
    hands.set(id, hand);

    // Pellizco: distancia pulgar-índice relativa al tamaño de la palma
    const ratio = dist(lm[4], lm[8]) / dist(lm[0], lm[9]);
    const was = hand.pinched;
    hand.pinched = was ? ratio < .5 : ratio < .28;
    const mid = { x: (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 };

    if (hand.pinched && !was) {
      const el = targetAt(mid.x, mid.y);
      if (el?.dataset.knob) hand.knob = { name: el.dataset.knob, y: mid.y, v: KNOBS[el.dataset.knob].get() };
      // Los botones solo responden al pellizco, para no activarlos sin querer
      else if (el && (mode === 'pellizco' || el.tagName === 'BUTTON')) press(el);
    }
    if (!hand.pinched) hand.knob = null;
    if (hand.knob) {
      const k = KNOBS[hand.knob.name];
      setKnob(hand.knob.name, hand.knob.v + (hand.knob.y - mid.y) / .3 * (k.max - k.min));
    }

    for (const f of fingers) {
      const key = id + ':' + f, p = lm[f];
      const s = tips.get(key) ?? { y: p.y, t, v: 0, armed: true, last: 0 };
      const dt = Math.max(1, t - s.t) / 1000;
      s.v = .4 * s.v + .6 * (p.y - s.y) / dt;
      s.y = p.y;
      s.t = t;
      // Un golpe por bajada: se rearma cuando el dedo frena o sube
      if (s.v < threshold * .25) s.armed = true;
      if (mode === 'golpe' && !hand.pinched && s.armed && s.v > threshold && t - s.last > 110) {
        const el = targetAt(p.x, p.y);
        if (el && el.dataset.pad !== undefined) {
          press(el, Math.min(1, .55 + (s.v - threshold) * .3));
          s.armed = false;
          s.last = t;
        }
      }
      tips.set(key, s);
    }

    // Dibujo de la mano
    g.fillStyle = '#ffffffaa';
    for (const p of lm) { g.beginPath(); g.arc(p.x * canvas.width, p.y * canvas.height, 3, 0, 7); g.fill(); }
    g.lineWidth = 3;
    g.strokeStyle = hand.pinched ? '#4dff9a' : '#ffb02e';
    const pinching = mode === 'pellizco' || hand.pinched;
    for (const f of pinching ? [4, 8] : fingers) {
      g.beginPath(); g.arc(lm[f].x * canvas.width, lm[f].y * canvas.height, 12, 0, 7); g.stroke();
    }
    if (pinching) {
      g.fillStyle = g.strokeStyle;
      g.beginPath(); g.arc(mid.x * canvas.width, mid.y * canvas.height, 7, 0, 7); g.fill();
    }
  });

  // Olvida las manos que salieron de cuadro
  for (const id of hands.keys()) if (!seen.has(id)) {
    hands.delete(id);
    for (const key of tips.keys()) if (key.startsWith(id + ':')) tips.delete(key);
  }
}

function resize() {
  canvas.width = stage.clientWidth;
  canvas.height = stage.clientHeight;
}
new ResizeObserver(resize).observe(stage);

async function start() {
  const btn = $('#btnCam'), status = $('#status');
  Audio2.resume();
  // MediaPipe necesita WebGL (aceleración gráfica) incluso en modo CPU
  const probe = document.createElement('canvas');
  if (!probe.getContext('webgl2') && !probe.getContext('webgl')) {
    status.textContent = 'No hay WebGL. Actualiza el controlador de tu tarjeta gráfica y vuelve a abrir la app.';
    return;
  }
  btn.disabled = true;
  try {
    status.textContent = 'Pidiendo permiso de cámara…';
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 }, facingMode: 'user' },
    });
    await video.play();
    stage.style.setProperty('--ar', video.videoWidth / video.videoHeight);

    status.textContent = 'Cargando detector de manos…';
    const { HandLandmarker, FilesetResolver } = await import(VERSION + '/vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks(VERSION + '/wasm');
    const create = delegate => HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numHands: 2,
    });
    const detector = await create('GPU').catch(() => create('CPU'));

    let lastTime = -1;
    const loop = () => {
      if (video.currentTime !== lastTime) {
        lastTime = video.currentTime;
        const now = performance.now();
        const res = detector.detectForVideo(video, now);
        onHands(res.landmarks.map(lm => lm.map(p => ({ x: 1 - p.x, y: p.y }))),
          res.handednesses.map(h => h[0].categoryName), now);
      }
      requestAnimationFrame(loop);
    };
    loop();
    status.textContent = 'Listo: muestra tus manos.';
    btn.textContent = 'Cámara activa';
  } catch (err) {
    console.error(err);
    video.srcObject?.getTracks().forEach(tr => tr.stop());
    video.srcObject = null;
    btn.disabled = false;
    status.textContent = err.name === 'NotAllowedError' ? 'Permiso de cámara denegado.'
      : err.name === 'NotFoundError' ? 'No encontré ninguna cámara.'
      : 'No pude iniciar: ' + err.message;
  }
}
const syncMode = () => ['#fingers', '#sens'].forEach(s => $(s).closest('label').hidden = $('#mode').value !== 'golpe');
$('#mode').onchange = e => { syncMode(); e.target.blur(); };
syncMode();
$('#btnCam').onclick = start;
window.onHands = onHands; // para pruebas
