// AR6 audio: same Web Audio engine as AR4/AR5 (the script clock runs on the AudioContext clock). Lines fire lazily.
// CAPCOM N06 takes: Eric, eleven_v4, radio chain (08_AUDIO/vo_capcom/processed), recorded 2026-12-09 (flow 9NQeWS14DOWuDQJzuD1x).
// STARE sound set (lean, MCQ 2026-12-09): SFX-SHUTTERS, TONE-SUNRISE, TONE-SUNSET new (sound effects v3, take A);
// Cupola room tone = AR5 ISS fans loop at -7 dB; STOP click = the shared UI-CONFIRM. A missing file is skipped (caption still shows).
// dur = speech length of the take (caption length).
const ENABLED = true;
const FILES = {
  room: 'AMB-CUPOLA_loop_v001.wav', ui: 'UI-CONFIRM_v001.mp3', shutters: 'SFX-SHUTTERS_v001.mp3',
  sunrise: 'TONE-SUNRISE_v001.mp3', sunset: 'TONE-SUNSET_v001.mp3',
  n1: 'vo_N06-01_v001.mp3', n2: 'vo_N06-02_v001.mp3', n3: 'vo_N06-03_v001.mp3', n4: 'vo_N06-04_v001.mp3', n5: 'vo_N06-05_v001.mp3',
};
// cue = script seconds (03_SCRIPTS/AR06_STARE_Ninety_Minutes.md)
export const VO = [
  { id: 'n1', cue: 5, dur: 4.96, text: 'Station, Houston. Fifteen hundred. Ten free minutes. Enjoy the view.' },
  { id: 'n2', cue: 17, dur: 10.96, text: 'Seven panes of glass, and below them, the whole thing: oceans the size of thoughts, cities like spilled salt, a storm you could cover with your thumb.' },
  { id: 'n3', cue: 32, dur: 7.12, text: 'You move at twenty-eight thousand kilometres an hour, and from here it feels like nothing. The planet just slides.' },
  { id: 'n4', cue: 44, dur: 2.96, text: 'In ninety minutes you will be back where you started.' },
  { id: 'n5', cue: 92, dur: 7.44, text: 'You will have seen a sunrise and a sunset, and you will have missed both, because you were looking at a lake you can\'t name.' },
];

export function createAudio(base = './assets/ar06/audio/') {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const buf = {}; let sources = []; let t0 = null; const missing = []; const loops = {};
  const decode = (ab) => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej));
  const loaded = ENABLED ? Promise.all(Object.entries(FILES).map(async ([k, f]) => {
    try { const r = await fetch(base + f); if (!r.ok) throw new Error(r.status); buf[k] = await decode(await r.arrayBuffer()); }
    catch (e) { missing.push(f); }
  })) : Promise.resolve(missing.push(...Object.values(FILES)));
  function play(k, at = ctx.currentTime, { loop = false, gain = null } = {}) {
    if (!buf[k]) return null;
    const s = ctx.createBufferSource(); s.buffer = buf[k]; s.loop = loop;
    s.connect(gain || ctx.destination); s.start(Math.max(at, ctx.currentTime)); sources.push(s); return s;
  }
  function loopIn(k, level = 1, fade = 1.5) {
    if (loops[k] || !buf[k]) return; const g = ctx.createGain(); g.connect(ctx.destination); const n = ctx.currentTime;
    g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(level, n + fade); loops[k] = g; play(k, n, { loop: true, gain: g });
  }
  return {
    ctx, loaded, missing, enabled: ENABLED,
    unlock() { return ctx.resume(); },
    get started() { return t0 !== null; },
    start() { t0 = ctx.currentTime + 0.12; loopIn('room', 1, 2); },
    /** the room tone dips while the orbit is stopped */
    dip(on) { if (loops.room) loops.room.gain.setTargetAtTime(on ? 0.45 : 1, ctx.currentTime, 0.2); },
    cue(k, ms = 0) { play(k, ctx.currentTime + Math.max(0, ms) / 1000 - (k[0] === 'n' ? 0.06 : 0)); },
    ui() { play('ui', ctx.currentTime + 0.01); },
    now() { return t0 === null ? 0 : Math.max(0, (ctx.currentTime - t0) * 1000); },
    stop() { for (const s of sources) { try { s.stop(); } catch (e) {} } sources = []; t0 = null; for (const k in loops) delete loops[k]; },
  };
}
