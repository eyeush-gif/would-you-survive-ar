// AR1 audio: Web Audio scheduler on the AudioContext clock (the experience clock follows it,
// so picture and sound cannot drift apart). Files and levels: approved mix v005 (2026-12-06).
// Times are script seconds (03_SCRIPTS/AR01_FLOAT_Wake_Up_In_The_Pod.md).
const FILES = {
  fans: 'AMB-ISS-FANS_loop_v001.wav',          // seamless 30.000 s loop (32 kHz mono WAV: MP3 padding would click)
  breath: 'SFX-BREATH-SLEEP_loop_v001.wav',    // seamless 8.000 s loop
  creak: 'SFX-BAG-CREAK_v001.mp3', zip: 'SFX-ZIP-LONG_v001.mp3', whoosh: 'SFX-FABRIC-WHOOSH_v001.mp3', ui: 'UI-CONFIRM_v001.mp3',
  n1: 'vo_N01-01_v001.mp3', n2: 'vo_N01-02_v001.mp3', n3: 'vo_N01-03_v001.mp3',
  n4: 'vo_N01-04_v001.mp3', n5: 'vo_N01-05_v002.mp3', n6: 'vo_N01-06_v001.mp3',
};
// radio-treated CAPCOM files start with a key-up click: the voice begins 0.06 s in
export const VO = [
  { id: 'n1', cue: 6, text: 'Station, Houston. Good morning.' },
  { id: 'n2', cue: 17, text: 'You are not lying down. There is no down.' },
  { id: 'n3', cue: 27, text: 'You are a body in a bag, tied to a wall, four hundred kilometres above a planet that is turning its night side toward you.' },
  { id: 'n4', cue: 52, text: 'Your spine has stretched; you are a little taller than you were on Earth.' },
  { id: 'n5', cue: 62, text: 'The station runs on GMT. Not Houston time, not Moscow time. London time, for no one in London.' },
  { id: 'n6', cue: 70, text: 'Station, Houston. Your day starts now.' },
];

export function createAudio(base = './assets/audio/') {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const buf = {}; let sources = []; let t0 = null; let breathGain = null;
  const decode = (ab) => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej));   // callback form: old Safari
  const loaded = Promise.all(Object.entries(FILES).map(async ([k, f]) => {
    const r = await fetch(base + f); if (!r.ok) throw new Error('audio ' + f + ' ' + r.status);
    buf[k] = await decode(await r.arrayBuffer());
  }));

  function play(k, at, { loop = false, gain = null } = {}) {
    const s = ctx.createBufferSource(); s.buffer = buf[k]; s.loop = loop;
    s.connect(gain || ctx.destination); s.start(Math.max(at, ctx.currentTime)); sources.push(s); return s;
  }
  function ramp(g, at, from, to, dur) { g.gain.setValueAtTime(from, at); g.gain.linearRampToValueAtTime(to, at + dur); }

  return {
    ctx, loaded,
    unlock() { return ctx.resume(); },                       // call inside the TAP TO START handler
    get started() { return t0 !== null; },
    /** schedule everything that has a fixed script time; returns nothing. */
    start() {
      t0 = ctx.currentTime + 0.12;
      const fans = ctx.createGain(); fans.connect(ctx.destination); ramp(fans, t0, 0, 1, 2);
      play('fans', t0, { loop: true, gain: fans });
      for (const v of VO) play(v.id, t0 + v.cue - 0.06);
      play('creak', t0 + 18);
      breathGain = ctx.createGain(); breathGain.connect(ctx.destination); breathGain.gain.value = 0; ramp(breathGain, t0 + 18, 0, 1, 1.5);
      play('breath', t0 + 18, { loop: true, gain: breathGain });
    },
    /** the zip happens when the reader taps (or at the 0:50 timeout): ms on the experience clock */
    zip(ms) {
      const at = t0 + ms / 1000;
      play('zip', at); play('whoosh', at + 2.0);
      breathGain.gain.cancelScheduledValues(at); ramp(breathGain, at, 1, 0, 1.5);
    },
    ui() { play('ui', ctx.currentTime + 0.01); },
    /** experience clock in ms (0 before start) */
    now() { return t0 === null ? 0 : Math.max(0, (ctx.currentTime - t0) * 1000); },
    stop() { for (const s of sources) { try { s.stop(); } catch (e) {} } sources = []; t0 = null; },
    durations() { const d = {}; for (const k in buf) d[k] = +buf[k].duration.toFixed(3); return d; },
  };
}
