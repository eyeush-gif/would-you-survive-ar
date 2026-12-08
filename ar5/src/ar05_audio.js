// AR5 audio: Web Audio on the AudioContext clock (same engine as AR4). Lines fire lazily, so the clock can hold at COULD YOU?.
// CAPCOM N05 takes: Eric, eleven_v4, radio chain (08_AUDIO/vo_capcom/processed), approved 2026-12-08. dur = speech length of the take.
// CRUMB sound set: ElevenLabs sound effects v3, take A, approved 2026-12-08 (08_AUDIO/sfx, ambience). A missing file is skipped (caption still shows).
const FILES = {
  fans: 'AMB-ISS-FANS_loop_v001.wav', airflow: 'SFX-AIRFLOW_loop_v001.wav', ui: 'UI-CONFIRM_v001.mp3',
  vac: 'SFX-VAC-CATCH_v001.mp3', tick: 'SFX-GRILLE-TICK_v001.mp3', buzz: 'SFX-SWITCH-BUZZ_v001.mp3', paper: 'SFX-PAPER-SLIDE_v001.mp3',
  n1: 'vo_N05-01_v001.mp3', n2: 'vo_N05-02_v001.mp3', n3: 'vo_N05-03_v001.mp3', n4: 'vo_N05-04_v001.mp3', n5: 'vo_N05-05_v001.mp3',
};
// cue = script seconds
export const VO = [
  { id: 'n1', cue: 4, dur: 3.84, text: 'Station, Houston. Thirteen-thirty. Enjoy your lunch.' },
  { id: 'n2', cue: 12, dur: 6.72, text: 'Lunch comes in a pouch, and the pouch has a hole for the water, and the water came from where you already know.' },
  { id: 'n3', cue: 24, dur: 10.40, text: 'There is no bread. Bread makes crumbs, and a crumb up here does not fall. It floats. Into a vent. Into a switch. Into someone\'s eye.' },
  { id: 'n4', cue: 60, dur: 3.84, text: 'So you eat tortillas. Every day, for months.' },
  { id: 'n5', cue: 76, dur: 3.28, text: 'Station, Houston. No sandwiches this time.' },
];

export function createAudio(base = './assets/ar05/audio/') {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const buf = {}; let sources = []; let t0 = null; const missing = []; const loops = {};
  const decode = (ab) => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej));
  const loaded = Promise.all(Object.entries(FILES).map(async ([k, f]) => {
    try { const r = await fetch(base + f); if (!r.ok) throw new Error(r.status); buf[k] = await decode(await r.arrayBuffer()); }
    catch (e) { missing.push(f); }
  }));
  function play(k, at = ctx.currentTime, { loop = false, gain = null } = {}) {
    if (!buf[k]) return null;
    const s = ctx.createBufferSource(); s.buffer = buf[k]; s.loop = loop;
    s.connect(gain || ctx.destination); s.start(Math.max(at, ctx.currentTime)); sources.push(s); return s;
  }
  function loopIn(k, level = 1, fade = 1.5) {
    if (loops[k]) return; const g = ctx.createGain(); g.connect(ctx.destination); const n = ctx.currentTime;
    g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(level, n + fade); loops[k] = g; play(k, n, { loop: true, gain: g });
  }
  return {
    ctx, loaded, missing,
    unlock() { return ctx.resume(); },
    get started() { return t0 !== null; },
    start() { t0 = ctx.currentTime + 0.12; loopIn('fans', 1, 2); },
    /** 0:16-1:00 soft directional air flow at the vent */
    airflow(on) { if (on) loopIn('airflow', 1, 1.5); else if (loops.airflow) { loops.airflow.gain.setTargetAtTime(0, ctx.currentTime, 0.5); delete loops.airflow; } },
    cue(k, ms = 0) { play(k, ctx.currentTime + Math.max(0, ms) / 1000 - (k[0] === 'n' ? 0.06 : 0)); },
    ui() { play('ui', ctx.currentTime + 0.01); },
    now() { return t0 === null ? 0 : Math.max(0, (ctx.currentTime - t0) * 1000); },
    stop() { for (const s of sources) { try { s.stop(); } catch (e) {} } sources = []; t0 = null; for (const k in loops) delete loops[k]; },
  };
}
