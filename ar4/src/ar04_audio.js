// AR4 audio: Web Audio on the AudioContext clock (same engine as AR3). Lines fire lazily: the script clock HOLDS while the
// reader turns the bolt and while CLIP IT / LET GO waits, so nothing after 0:45 can be pre-scheduled.
// CAPCOM N04 takes: Eric, eleven_v4, radio chain (08_AUDIO/vo_capcom/processed), approved 2026-12-08. dur = speech length of the take.
// SFX + AMB-SUIT: ElevenLabs sound effects v3, take A, approved 2026-12-08 (08_AUDIO/sfx, ambience). A missing file is skipped (caption still shows).
const FILES = {
  fans: 'AMB-ISS-FANS_loop_v001.wav', suit: 'AMB-SUIT_loop_v001.wav', ui: 'UI-CONFIRM_v001.mp3',
  clink: 'SFX-METAL-CLINK_v001.mp3', taut: 'SFX-TETHER-TAUT_v001.mp3', ratchet: 'SFX-RATCHET_v001.mp3', clip: 'SFX-CLIP_v001.mp3',
  n1: 'vo_N04-01_v001.mp3', n2: 'vo_N04-02_v001.mp3', n3: 'vo_N04-03_v001.mp3', n4: 'vo_N04-04_v001.mp3',
  n5a: 'vo_N04-05a_v001.mp3', n5b: 'vo_N04-05b_v001.mp3', n6: 'vo_N04-06_v001.mp3',
};
// cue = script seconds; branch lines carry `branch` and are cued by the experience when the choice is made.
export const VO = [
  { id: 'n1', cue: 4, dur: 4.08, text: 'Station, Houston. Ten-thirty. Something is broken.' },
  { id: 'n2', cue: 14, dur: 2.40, text: 'Some days, the job is outside.' },
  { id: 'n3', cue: 22, dur: 7.68, text: 'It takes hours to get into the suit. Then the hatch opens, and there is nothing below your boots for four hundred kilometres.' },
  { id: 'n4', cue: 36, dur: 6.56, text: 'You hold on with one hand and turn a bolt with the other, and the whole Earth rolls past behind your wrench.' },
  { id: 'n5a', cue: 63, dur: 2.24, branch: 'a', text: 'Good. Every tool is tethered.' },
  { id: 'n5b', cue: 63.5, dur: 3.44, branch: 'b', text: 'A dropped bolt does not fall. It just leaves.' },
  { id: 'n6', cue: 78, dur: 8.56, text: 'Up here there is no one to call. You are the plumber, the electrician and the mechanic, and the nearest hardware shop is a rocket launch away.' },
];

export function createAudio(base = './assets/ar04/audio/') {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const buf = {}; let sources = []; let t0 = null; const missing = []; let fansGain = null, suitGain = null;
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
  return {
    ctx, loaded, missing,
    unlock() { return ctx.resume(); },
    get started() { return t0 !== null; },
    start() {
      t0 = ctx.currentTime + 0.12;
      fansGain = ctx.createGain(); fansGain.connect(ctx.destination); fansGain.gain.setValueAtTime(0, t0); fansGain.gain.linearRampToValueAtTime(1, t0 + 2);
      suitGain = ctx.createGain(); suitGain.connect(ctx.destination); suitGain.gain.setValueAtTime(0, t0);
      play('fans', t0, { loop: true, gain: fansGain }); play('suit', t0, { loop: true, gain: suitGain });
    },
    /** 0:12: station room tone out, inside-helmet breathing in (vacuum: no outside sound) */
    goOutside() { if (!fansGain) return; const n = ctx.currentTime; fansGain.gain.setTargetAtTime(0, n, 0.6); suitGain.gain.setTargetAtTime(1, n, 0.8); },
    cue(k, ms = 0) { play(k, ctx.currentTime + Math.max(0, ms) / 1000 - (k[0] === 'n' ? 0.06 : 0)); },
    ui() { play('ui', ctx.currentTime + 0.01); },
    now() { return t0 === null ? 0 : Math.max(0, (ctx.currentTime - t0) * 1000); },
    stop() { for (const s of sources) { try { s.stop(); } catch (e) {} } sources = []; t0 = null; fansGain = suitGain = null; },
  };
}
