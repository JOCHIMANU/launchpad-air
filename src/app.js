// Pads, perillas, secuenciador y guardado de sonidos.
const $ = s => document.querySelector(s);
const NSTEPS = 32; // 2 compases de 16avos
const factory = Audio2.kit();
const COLS = { 4: 2, 6: 3, 8: 4, 9: 3, 12: 4, 16: 4 };
let size = +localStorage.getItem('airpad-grid') || 4; // pads visibles por banco
if (!COLS[size]) size = 4;

// Banco A trae la batería sintetizada; banco B está libre para tus sonidos.
const pads = Array.from({ length: 32 }, (_, i) => ({
  name: i < 16 ? factory[i][0] : 'Vacío',
  buffer: i < 16 ? factory[i][1] : null,
  pitch: 0, vol: .9,
  steps: Array(NSTEPS).fill(false),
}));

let bank = 0, sel = 0, playing = false, recording = false, step = 0, nextTime = 0, timer = null, origin = [];
const settings = { bpm: 90, swing: 56, filter: 100, vol: 80, vinyl: 0 };

// ---------- Guardado (IndexedDB) ----------
const db = new Promise((ok, fail) => {
  const r = indexedDB.open('airpad', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('sounds');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});
const store = async mode => (await db).transaction('sounds', mode).objectStore('sounds');

async function loadFile(i, file, save = true) {
  try {
    const buffer = await Audio2.decode(await file.arrayBuffer());
    Object.assign(pads[i], { buffer, name: file.name.replace(/\.[^.]+$/, '') });
    if (save) (await store('readwrite')).put(file, i);
    render();
    return true;
  } catch {
    $('#status').textContent = `No pude leer "${file.name}" como audio.`;
    return false;
  }
}

async function restore() {
  const s = await store('readonly');
  const keys = s.getAllKeys(), files = s.getAll();
  files.onsuccess = () => files.result.forEach((f, n) => loadFile(keys.result[n], f, false));
}

// ---------- Interfaz ----------
const padEls = Array.from({ length: 16 }, (_, i) => {
  const el = document.createElement('div');
  el.className = 'pad';
  el.dataset.hit = '';
  el.dataset.pad = i;
  return $('#pads').appendChild(el);
});

const stepEls = Array.from({ length: NSTEPS }, (_, i) => {
  const el = document.createElement('button');
  el.className = 'step';
  el.onclick = () => { pads[sel].steps[i] = !pads[sel].steps[i]; render(); };
  return $('#steps').appendChild(el);
});

const KNOBS = {
  bpm:    { label: 'BPM',    min: 60, max: 140, get: () => settings.bpm,    set: v => settings.bpm = v },
  swing:  { label: 'Swing',  min: 50, max: 72,  get: () => settings.swing,  set: v => settings.swing = v, fmt: v => v + '%' },
  filter: { label: 'Filtro', min: 0,  max: 100, get: () => settings.filter, set: v => { settings.filter = v; Audio2.setFilter(200 * 90 ** (v / 100)); } },
  pitch:  { label: 'Tono',   min: -12, max: 12, get: () => pads[sel].pitch, set: v => pads[sel].pitch = v, fmt: v => (v > 0 ? '+' : '') + v },
  vol:    { label: 'Volumen', min: 0, max: 100, get: () => settings.vol,    set: v => { settings.vol = v; Audio2.setVolume(v / 100); } },
  vinyl:  { label: 'Vinilo', min: 0,  max: 100, get: () => settings.vinyl,  set: v => { settings.vinyl = v; Audio2.setVinyl(v / 100 * .6); } },
};

function setKnob(name, value) {
  const k = KNOBS[name];
  k.set(Math.round(Math.max(k.min, Math.min(k.max, value))));
  renderKnobs();
}

function renderKnobs() {
  document.querySelectorAll('[data-knob]').forEach(el => {
    const k = KNOBS[el.dataset.knob], v = k.get();
    el.innerHTML = `${k.label}<b>${k.fmt ? k.fmt(v) : v}</b><i style="--v:${(v - k.min) / (k.max - k.min) * 100}%"></i>`;
  });
}

function render() {
  padEls.forEach((el, i) => {
    const p = pads[bank * 16 + i];
    el.hidden = i >= size;
    el.textContent = p.name;
    el.classList.toggle('empty', !p.buffer);
    el.classList.toggle('sel', bank * 16 + i === sel);
  });
  $('#pads').style.gridTemplateColumns = `repeat(${COLS[size]}, 1fr)`;
  $('#grid').value = size;
  stepEls.forEach((el, i) => el.classList.toggle('on', pads[sel].steps[i]));
  $('#selName').textContent = `Pista: ${pads[sel].name}`;
  $('#btnBank').textContent = `Banco ${'AB'[bank]}`;
  $('#btnPlay').classList.toggle('on', playing);
  $('#btnPlay').textContent = playing ? '■ Stop' : '▶ Play';
  $('#btnRec').classList.toggle('on', recording);
  renderKnobs();
}

function flash(el) {
  el.classList.add('hit');
  clearTimeout(el.t);
  el.t = setTimeout(() => el.classList.remove('hit'), 110);
}

// ---------- Tocar ----------
function hitPad(i, strength = 1) {
  Audio2.resume();
  sel = i;
  const p = pads[i];
  if (p.buffer) {
    Audio2.play(p.buffer, { vol: p.vol * strength, semis: p.pitch });
    if (recording && playing) record(i);
  }
  flash(padEls[i % 16]);
  render();
}

// Cuantiza al 16avo más cercano según lo que está sonando.
function record(i) {
  const now = Audio2.ctx.currentTime;
  const candidates = [...origin, { step, time: nextTime }];
  const best = candidates.reduce((a, b) => Math.abs(b.time - now) < Math.abs(a.time - now) ? b : a);
  pads[i].steps[best.step] = true;
  // Si ese paso aún no está programado, ya sonó en vivo: no lo dupliques.
  if (best.time === nextTime) pads[i].skip = best.step;
}

// Activa cualquier elemento tocable (lo usan manos, ratón y teclado).
function press(el, strength = 1) {
  if (el.dataset.pad !== undefined) return hitPad(bank * 16 + +el.dataset.pad, strength);
  el.click();
}

// ---------- Secuenciador ----------
function schedule() {
  while (nextTime < Audio2.ctx.currentTime + .1) {
    pads.forEach((p, i) => {
      if (i % 16 >= size) return;
      if (p.skip === step) { delete p.skip; return; }
      if (p.steps[step] && p.buffer) Audio2.play(p.buffer, { vol: p.vol, semis: p.pitch, when: nextTime });
    });
    const s = step;
    setTimeout(() => playing && stepEls.forEach((el, i) => el.classList.toggle('now', i === s)), Math.max(0, (nextTime - Audio2.ctx.currentTime) * 1000));
    origin = [...origin, { step, time: nextTime }].slice(-4);
    // Swing: el primer 16avo de cada par dura más
    const pair = 30 / settings.bpm;
    nextTime += pair * (step % 2 === 0 ? settings.swing : 100 - settings.swing) / 100;
    step = (step + 1) % NSTEPS;
  }
}

function togglePlay() {
  Audio2.resume();
  playing = !playing;
  clearInterval(timer);
  if (playing) {
    step = 0;
    origin = [];
    nextTime = Audio2.ctx.currentTime + .05;
    timer = setInterval(schedule, 25);
  } else {
    pads.forEach(p => delete p.skip);
    setTimeout(() => stepEls.forEach(el => el.classList.remove('now')), 120);
  }
  render();
}

function setSize(n) {
  size = n;
  localStorage.setItem('airpad-grid', n);
  if (sel % 16 >= size) sel = bank * 16;
  render();
}
$('#grid').onchange = e => { setSize(+e.target.value); e.target.blur(); };
$('#btnPlay').onclick = togglePlay;
$('#btnRec').onclick = () => { recording = !recording; if (recording && !playing) togglePlay(); else render(); };
$('#btnBank').onclick = () => { bank ^= 1; sel = bank * 16 + sel % 16; render(); };
$('#btnClearPad').onclick = () => { pads[sel].steps.fill(false); render(); };
$('#btnClearAll').onclick = () => { pads.forEach(p => p.steps.fill(false)); render(); };
$('#btnDemo').onclick = () => {
  const demo = { 0: [0, 7, 10, 16, 19, 23, 26], 1: [4, 12, 20, 28], 2: [...Array(16)].map((_, i) => i * 2) };
  Object.entries(demo).forEach(([i, on]) => pads[i].steps = pads[i].steps.map((_, s) => on.includes(s)));
  if (!playing) togglePlay(); else render();
};

// ---------- Carga de sonidos ----------
$('#btnLoad').onclick = () => $('#fileMany').click();
$('#btnOne').onclick = () => $('#fileOne').click();
$('#fileOne').onchange = e => { if (e.target.files[0]) loadFile(sel, e.target.files[0]); e.target.value = ''; };

// Varios archivos: llenan desde el banco B (o desde el pad elegido si ya estás en B).
async function loadMany(files, start = bank ? sel : 16) {
  const list = [...files].sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true })).slice(0, 32 - start);
  let ok = 0;
  for (const [n, f] of list.entries()) ok += await loadFile(start + n, f);
  if (ok) {
    bank = Math.floor(start / 16);
    sel = start;
    const needed = start % 16 + list.length;
    if (needed > size) setSize(Object.keys(COLS).map(Number).find(n => n >= needed) ?? 16);
    $('#status').textContent = `${ok} sonido(s) cargado(s) en el banco ${'AB'[bank]}.`;
    render();
  }
}
$('#fileMany').onchange = e => { loadMany(e.target.files); e.target.value = ''; };

addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault();
  const pad = e.target.closest?.('.pad');
  const files = e.dataTransfer.files;
  if (files.length) loadMany(files, pad ? bank * 16 + +pad.dataset.pad : bank ? sel : 16);
});

// ---------- Ratón y teclado ----------
let drag = null;
$('#stage').addEventListener('pointerdown', e => {
  const el = e.target.closest('[data-hit]');
  if (!el || el.tagName === 'BUTTON') return;
  if (el.dataset.knob) drag = { name: el.dataset.knob, y: e.clientY, v: KNOBS[el.dataset.knob].get() };
  else press(el);
});
addEventListener('pointermove', e => {
  if (!drag) return;
  const k = KNOBS[drag.name];
  setKnob(drag.name, drag.v + (drag.y - e.clientY) / 150 * (k.max - k.min));
});
addEventListener('pointerup', () => drag = null);

const KEYMAP = ['1', '2', '3', '4', 'q', 'w', 'e', 'r', 'a', 's', 'd', 'f', 'z', 'x', 'c', 'v'];
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') { e.preventDefault(); document.activeElement.blur(); return togglePlay(); }
  const i = KEYMAP.indexOf(e.key.toLowerCase());
  if (i >= 0 && i < size) hitPad(bank * 16 + i);
});

render();
restore();
