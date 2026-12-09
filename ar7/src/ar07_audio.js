// AR7 audio: same Web Audio engine as AR4-AR6 (the script clock runs on the AudioContext clock). Lines fire lazily.
// Recorded 2026-12-09 (lean set, MCQ): CAPCOM N07 = Eric, eleven_v4, [briskly], radio chain (08_AUDIO/vo_capcom/processed), flow hJXHtQZMk7IIONJZ797k.
// GROW SFX (sound effects v3, A/B in assets/ar07/audio/takes, picks copied as _v001): one-shots -30 LUFS, LED hum loop -44 LUFS;
// room tone = AR5 ISS fans, UI = shared UI-CONFIRM. A missing file is skipped (caption still shows). Cue names match 03_SCRIPTS/AR07_GROW_Dont_Drown_It.md (sound design).
// dur = speech length of the take (word timings) = caption length.
const ENABLED = true;
const FILES = {
  room: 'AMB-ISS-FANS_loop_v001.wav', hum: 'AMB-LED-HUM_loop_v001.wav', ui: 'UI-CONFIRM_v001.mp3',
  syringe: 'SFX-SYRINGE_v001.mp3', wobble: 'SFX-BUBBLE-WOBBLE_v001.mp3', grow: 'SFX-LEAF-GROW_v001.mp3', glug: 'SFX-DROWN-GLUG_v001.mp3',
  light: 'SFX-LIGHT-SWITCH_v001.mp3', snap: 'SFX-LEAF-SNAP_v001.mp3',
  n1: 'vo_N07-01_v001.mp3', n2: 'vo_N07-02_v001.mp3', n3: 'vo_N07-03_v001.mp3', n4: 'vo_N07-04_v001.mp3', n5: 'vo_N07-05_v001.mp3', n6: 'vo_N07-06_v001.mp3',
};
// cue = script seconds. n5 is the drowning branch (cue null: fired by the care game); n6 is relative to HARVEST (cue set at run time).
export const VO = [
  { id: 'n1', cue: 4, dur: 3.92, text: 'Station, Houston. Sixteen-thirty. Time to check on your plants.' },
  { id: 'n2', cue: 12, dur: 4.56, text: "In a box the size of a carry-on bag, something is alive that isn't you." },
  { id: 'n3', cue: 22, dur: 4.8, text: 'Lettuce. A few leaves of it, under a light so pink it looks like a nightclub.' },
  { id: 'n4', cue: 40, dur: 5.44, text: "Water doesn't sink into the soil; it sits around the roots in a bubble and drowns them if you let it." },
  { id: 'n5', cue: null, dur: 3.12, text: 'Too much. You water carefully, and you wait.' },
  { id: 'n6', cue: null, dur: 8.48, text: "One day you get to eat something you grew four hundred kilometres from the nearest field. It tastes like lettuce. It tastes like the best thing you've ever eaten." },
];

export function createAudio(base = './assets/ar07/audio/') {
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
    start() { t0 = ctx.currentTime + 0.12; loopIn('room', 0.8, 2); },
    hum() { loopIn('hum', 0.5, 2.5); },
    cue(k, ms = 0) { play(k, ctx.currentTime + Math.max(0, ms) / 1000 - (k[0] === 'n' ? 0.06 : 0)); },
    ui() { play('ui', ctx.currentTime + 0.01); },
    now() { return t0 === null ? 0 : Math.max(0, (ctx.currentTime - t0) * 1000); },
    stop() { for (const s of sources) { try { s.stop(); } catch (e) {} } sources = []; t0 = null; for (const k in loops) delete loops[k]; },
  };
}
