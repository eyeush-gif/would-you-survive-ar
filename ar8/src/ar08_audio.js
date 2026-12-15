// AR8 audio: same Web Audio engine as AR4-AR7 (the script clock runs on the AudioContext clock). Lines fire lazily.
// SOUND ON (2026-12-12): CAPCOM N08-01..04 (Eric, recorded 2026-12-09) + home voice D08-01 inside CALL-KITCHEN + free DSP set
// from 08_AUDIO/make_ar08_call.py (kitchen bed = DSP stand-in until an ElevenLabs bed exists). Missing files stay silent; captions always show.
// Plan (MCQ 2026-12-09, lean + free DSP): CAPCOM N08-01..04 = Eric (eleven_v4, [briskly], radio chain), home voice D08-01, kitchen
// ambience and paper unfold from ElevenLabs (one take each); dial tone, rings, data chirps and the link break made free with ffmpeg.
// The call is pre-baked in pieces so it can follow the reader's tap: dial (2.5 s), ring (2.5 s per ring), kitchen + "Hello?" from
// pick-up until 0:45, then CALL-BREAK (the same kitchen through dropouts / stutter / bit-crush, 4 s) and dead silence at 0:49.
// dur = estimated speech length (about 2.6 words a second) = caption length.
const ENABLED = true;
const FILES = {
  room: 'AMB-ISS-FANS_loop_v001.wav', ui: 'UI-CONFIRM_v001.mp3', chirps: 'SFX-DATA-CHIRP_loop_v001.mp3',
  dial: 'SFX-DIALTONE_v001.mp3', ring: 'SFX-RING_v001.mp3', kitchen: 'CALL-KITCHEN_v001.mp3', breakup: 'CALL-BREAK_v001.mp3', paper: 'SFX-PAPER-UNFOLD_v001.mp3',
  n1: 'vo_N08-01_v001.mp3', n2: 'vo_N08-02_v001.mp3', n3: 'vo_N08-03_v001.mp3', n4: 'vo_N08-04_v001.mp3',
};
// cue = script seconds (03_SCRIPTS/AR08_CALL_The_Link_Drops.md); the home voice is fired by the call (relative to pick-up).
export const VO = [
  { id: 'n1', cue: 4, dur: 4.72, text: "Station, Houston. Nineteen-thirty. You're off the clock. Enjoy your evening." },
  { id: 'n2', cue: 12, dur: 3.68, text: 'Up here, there is a phone. You can dial your mother from orbit.' },
  { id: 'n3', cue: 52, dur: 6.16, text: 'Then the satellite link drops, because the station has moved out of range, and she is gone mid-sentence.' },
  { id: 'n4', cue: 68, dur: 7.44, text: 'Once a week you see their faces on a screen. You learn to save things up to tell them. You learn which things not to tell them at all.' },
];

export function createAudio(base = './assets/ar08/audio/') {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const buf = {}; let sources = []; let t0 = null; const missing = []; const loops = {};
  const decode = (ab) => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej));
  const loaded = ENABLED ? Promise.all(Object.entries(FILES).map(async ([k, f]) => {
    try { const r = await fetch(base + f); if (!r.ok) throw new Error(r.status); buf[k] = await decode(await r.arrayBuffer()); }
    catch (e) { missing.push(f); }
  })) : Promise.resolve(missing.push(...Object.values(FILES)));
  function play(k, at = ctx.currentTime, { loop = false, gain = null, offset = 0 } = {}) {
    if (!buf[k]) return null;
    const s = ctx.createBufferSource(); s.buffer = buf[k]; s.loop = loop;
    s.connect(gain || ctx.destination); s.start(Math.max(at, ctx.currentTime), offset); sources.push(s); return s;
  }
  function loopIn(k, level = 1, fade = 1.5) {
    if (loops[k] || !buf[k]) return; const g = ctx.createGain(); g.connect(ctx.destination); const n = ctx.currentTime;
    g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(level, n + fade); loops[k] = g; play(k, n, { loop: true, gain: g });
  }
  let kitchen = null;
  return {
    ctx, loaded, missing, enabled: ENABLED,
    unlock() { return ctx.resume(); },
    get started() { return t0 !== null; },
    start() { t0 = ctx.currentTime + 0.12; loopIn('room', 0.8, 2); },
    chirps(on) { if (on) loopIn('chirps', 0.35, 1.5); else if (loops.chirps) loops.chirps.gain.setTargetAtTime(0, ctx.currentTime, 0.3); },
    cue(k, ms = 0) { play(k, ctx.currentTime + Math.max(0, ms) / 1000 - (k[0] === 'n' ? 0.06 : 0)); },
    /** the call line: kitchen from pick-up, cut to the breakup at 0:45 */
    kitchenStart() { kitchen = play('kitchen'); },
    breakup() { if (kitchen) { try { kitchen.stop(); } catch (e) {} kitchen = null; } play('breakup'); },
    ui() { play('ui', ctx.currentTime + 0.01); },
    now() { return t0 === null ? 0 : Math.max(0, (ctx.currentTime - t0) * 1000); },
    seek(ms) { t0 = ctx.currentTime - ms / 1000; },
    stop() { for (const s of sources) { try { s.stop(); } catch (e) {} } sources = []; t0 = null; kitchen = null; for (const k in loops) delete loops[k]; },
  };
}
