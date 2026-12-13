// Motor de audio: batería sintetizada de fábrica, samples propios, filtro y ruido de vinilo.
const Audio2 = (() => {
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  const master = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  const comp = ctx.createDynamicsCompressor();
  filter.type = 'lowpass';
  filter.frequency.value = 18000;
  master.connect(filter).connect(comp).connect(ctx.destination);

  const SR = ctx.sampleRate;
  const make = (secs, fn) => {
    const buf = ctx.createBuffer(1, Math.floor(SR * secs), SR);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.max(-1, Math.min(1, fn(i / SR)));
    return buf;
  };
  const noise = () => Math.random() * 2 - 1;
  const env = (t, k) => Math.exp(-t * k);
  const sine = (f, t) => Math.sin(2 * Math.PI * f * t);
  // Barrido de tono: fase integrada de f(t) = end + (start-end)·e^(-kt)
  const sweep = (t, start, end, k) => Math.sin(2 * Math.PI * (end * t + (start - end) / k * (1 - env(t, k))));
  const hat = (secs, k) => { let p = 0; return make(secs, t => { const n = noise(), h = n - p; p = n; return h * .35 * env(t, k); }); };
  const chord = (...f) => make(1.4, t => f.reduce((s, n) => s + sine(n, t) + .3 * sine(n * 2, t), 0) * .12 * env(t, 2.5));

  const kit = () => [
    ['Kick', make(.45, t => sweep(t, 160, 48, 28) * env(t, 7) * 1.3)],
    ['Snare', make(.3, t => noise() * .6 * env(t, 16) + sine(190, t) * .6 * env(t, 22))],
    ['Hat', hat(.08, 60)],
    ['Clap', make(.3, t => noise() * .7 * (t < .03 ? env(t % .01, 300) : env(t - .03, 18)))],
    ['Hat abierto', hat(.4, 9)],
    ['Rim', make(.08, t => (sine(1750, t) + noise() * .4) * .6 * env(t, 80))],
    ['Tom', make(.4, t => sweep(t, 220, 100, 14) * env(t, 8))],
    ['Kick 808', make(1.1, t => sweep(t, 110, 42, 18) * env(t, 2.6))],
    ['Bajo Do', make(.7, t => (sine(65.41, t) + .25 * sine(130.8, t)) * .8 * env(t, 3))],
    ['Bajo Sol', make(.7, t => (sine(49, t) + .25 * sine(98, t)) * .8 * env(t, 3))],
    ['Acorde Cm7', chord(261.6, 311.1, 392, 466.2)],
    ['Acorde Fm7', chord(349.2, 415.3, 523.3, 622.3)],
    ['Shaker', make(.12, t => noise() * .25 * Math.sin(Math.PI * t / .12))],
    ['Cowbell', make(.3, t => (Math.sign(sine(540, t)) + Math.sign(sine(800, t))) * .2 * env(t, 14))],
    ['Scratch', make(.3, t => Math.sin(2 * Math.PI * (500 * t - 45 * Math.cos(2 * Math.PI * 7 * t))) * .4 * env(t, 5))],
    ['Crash', hat(1.3, 3)],
  ];

  function play(buffer, { vol = 1, semis = 0, when = 0 } = {}) {
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = 2 ** (semis / 12);
    g.gain.value = vol;
    src.connect(g).connect(master);
    src.start(when);
    return src;
  }

  // Crujido de vinilo en bucle
  const crackle = ctx.createGain();
  crackle.gain.value = 0;
  const loop = ctx.createBufferSource();
  loop.buffer = make(3, () => Math.random() < .0006 ? noise() * .8 : noise() * .012);
  loop.loop = true;
  loop.connect(crackle).connect(filter);
  loop.start();

  return {
    ctx, play, kit,
    decode: data => ctx.decodeAudioData(data),
    setVolume: v => master.gain.value = v,
    setFilter: hz => filter.frequency.setTargetAtTime(hz, ctx.currentTime, .02),
    setVinyl: v => crackle.gain.value = v,
    resume: () => ctx.state === 'suspended' && ctx.resume(),
  };
})();
