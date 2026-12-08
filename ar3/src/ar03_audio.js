// AR3 audio: Web Audio on the AudioContext clock. Lines are fired lazily by the experience (the script clock HOLDS while the
// reader is asked to tap COPY, so nothing after 0:35 can be pre-scheduled).
// CAPCOM N03 takes: 08_AUDIO/vo_capcom/processed (key-up click first: the voice starts 0.06 s in). A missing file is skipped (caption still shows).
const FILES = {
  fans: 'AMB-ISS-FANS_loop_v001.wav', ui: 'UI-CONFIRM_v001.mp3',
  n1: 'vo_N03-01_v001.mp3', n2: 'vo_N03-02_v001.mp3', n3: 'vo_N03-03_v001.mp3', n4: 'vo_N03-04_v001.mp3', n5: 'vo_N03-05_v001.mp3',
  n6: 'vo_N03-06_v001.mp3', n7: 'vo_N03-07_v001.mp3', n8: 'vo_N03-08_v001.mp3', n9: 'vo_N03-09_v001.mp3', n10: 'vo_N03-10_v001.mp3',
  how: 'vo_N03-HOW_v001.mp3',
};
// cue = script seconds; dur = speech length of the take (Eric, eleven_v4, radio chain = AR2; recorded + approved 2026-12-08).
export const VO = [
  { id: 'n1', cue: 4, dur: 5.68, text: 'Station, Houston, on space-to-ground one. Good morning. Ready for the daily planning conference?' },
  { id: 'n2', cue: 14, dur: 5.68, text: 'Every morning a voice from Mission Control reads you your day, cut into five-minute blocks.' },
  { id: 'n3', cue: 24, dur: 2.80, text: 'And you say the only word that matters up here.' },
  { id: 'n4', cue: 36, dur: 4.16, text: 'Ten-thirty. The fan in Node 3 is down. Again.' },
  { id: 'n5', cue: 42, dur: 4.24, text: 'Twelve hundred. Two hours on the treadmill. No excuses.' },
  { id: 'n6', cue: 48, dur: 3.20, text: 'Thirteen-thirty. Lunch. Tortillas.' },
  { id: 'n7', cue: 53, dur: 3.28, text: 'Fifteen hundred. Ten free minutes at the window.' },
  { id: 'n8', cue: 58, dur: 5.44, text: 'And before all that: blood draw, eye scan, saliva, and log your breakfast.' },
  { id: 'n9', cue: 64, dur: 6.08, text: 'You are the most expensive piece of lab equipment on board, and you are the only one that complains.' },
  { id: 'n10', cue: 74, dur: 3.76, text: "Station, Houston. That's the plan. Have a good day up there." },
];
export const HOW = { id: 'how', dur: 2.16, text: 'Station, Houston. How copy?' };

export function createAudio(base = './assets/ar03/audio/') {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const buf = {}; let sources = []; let t0 = null; const missing = [];
  const decode = (ab) => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej));
  const loaded = Promise.all(Object.entries(FILES).map(async ([k, f]) => {
    try { const r = await fetch(base + f); if (!r.ok) throw new Error(r.status); buf[k] = await decode(await r.arrayBuffer()); }
    catch (e) { missing.push(f); }                                   // optional: placeholder until recorded
  }));
  function play(k, at = ctx.currentTime, { loop = false, gain = null } = {}) {
    if (!buf[k]) return null;
    const s = ctx.createBufferSource(); s.buffer = buf[k]; s.loop = loop;
    s.connect(gain || ctx.destination); s.start(Math.max(at, ctx.currentTime)); sources.push(s); return s;
  }
  return {
    ctx, loaded, missing,
    unlock() { return ctx.resume(); },
    get started() { return t0 !== null; },
    start() {
      t0 = ctx.currentTime + 0.12;
      const fans = ctx.createGain(); fans.connect(ctx.destination); fans.gain.setValueAtTime(0, t0); fans.gain.linearRampToValueAtTime(1, t0 + 2);
      play('fans', t0, { loop: true, gain: fans });
    },
    /** play a line or sound in `ms` milliseconds (0 = now) */
    cue(k, ms = 0) { play(k, ctx.currentTime + Math.max(0, ms) / 1000 - (k[0] === 'n' || k === 'how' ? 0.06 : 0)); },
    ui() { play('ui', ctx.currentTime + 0.01); },
    now() { return t0 === null ? 0 : Math.max(0, (ctx.currentTime - t0) * 1000); },
    stop() { for (const s of sources) { try { s.stop(); } catch (e) {} } sources = []; t0 = null; },
  };
}
