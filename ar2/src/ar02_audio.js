// AR2 audio: Web Audio scheduler on the AudioContext clock (the experience clock follows it).
// Files and levels: approved CAPCOM takes + mix v001 (SFX take A, all at unity: levels are baked into the files), 2026-12-06.
// Times are script seconds (03_SCRIPTS/AR02_WIPE_Follow_The_Drop.md).
const FILES = {
  fans: 'AMB-ISS-FANS_loop_v001.wav',
  wipe: 'SFX-WIPE-CLOTH_v001.mp3', fan: 'SFX-UWMS-FAN_v001.mp3', tick: 'SFX-PIPE-TICK_v001.mp3', gurgle: 'SFX-HOSE-GURGLE_v001.mp3',
  boil: 'SFX-BOIL-LOW_v001.mp3', filter: 'SFX-FILTER-CLICK_v001.mp3', bubble: 'SFX-POUCH-BUBBLE_v001.mp3', wobble: 'SFX-WATERBALL-WOBBLE_v001.mp3',
  ui: 'UI-CONFIRM_v001.mp3',
  n1: 'vo_N02-01_v001.mp3', n2: 'vo_N02-02_v001.mp3', n3: 'vo_N02-03_v001.mp3', n4: 'vo_N02-04_v001.mp3',
  n5: 'vo_N02-05_v001.mp3', n6: 'vo_N02-06_v001.mp3', n7: 'vo_N02-07_v001.mp3', n8: 'vo_N02-08_v002.mp3',
};
// radio-treated CAPCOM files start with a key-up click: the voice begins 0.06 s in. dur = speech length of the approved take.
export const VO = [
  { id: 'n1', cue: 5, dur: 4.08, text: 'Station, Houston. Oh-seven-thirty. Bathroom first.' },
  { id: 'n2', cue: 14, dur: 5.92, text: 'The toilet is a fan, a funnel and a hose, and it cost twenty-three million dollars.' },
  { id: 'n3', cue: 25, dur: 4.08, text: 'You learn to aim. You learn not to think about where it goes.' },
  { id: 'n4', cue: 33, dur: 2.64, text: 'Then you learn exactly where it goes.' },
  { id: 'n5', cue: 58, dur: 7.44, text: 'Every drop on board is caught: sweat off your skin, breath on the windows, what you left in the toilet ten minutes ago.' },
  { id: 'n6', cue: 68, dur: 4.48, text: 'It is filtered, boiled, cleaned, and handed back to you in a pouch.' },
  { id: 'n7', cue: 76, dur: 1.60, text: 'You drink it with your coffee.' },
  { id: 'n8', cue: 88, dur: 5.52, text: 'There is no shower. Water will not fall here. It clings to you in trembling blobs.' },
];
// the drop reaches a station every 5 s after FLUSH (mix v001): gurgle +1, boil +5 (2), filter +10 (3), bubble +20 (5)
export const FLUSH_SFX = [['fan', 0], ['gurgle', 1], ['boil', 5], ['filter', 10], ['bubble', 20]];

export function createAudio(base = './assets/ar02/audio/') {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const buf = {}; let sources = []; let t0 = null;
  const decode = (ab) => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej));
  const loaded = Promise.all(Object.entries(FILES).map(async ([k, f]) => {
    const r = await fetch(base + f); if (!r.ok) throw new Error('audio ' + f + ' ' + r.status);
    buf[k] = await decode(await r.arrayBuffer());
  }));
  function play(k, at, { loop = false, gain = null, stopAt = null } = {}) {
    const s = ctx.createBufferSource(); s.buffer = buf[k]; s.loop = loop;
    s.connect(gain || ctx.destination); s.start(Math.max(at, ctx.currentTime)); if (stopAt) s.stop(stopAt); sources.push(s); return s;
  }
  function ramp(g, at, from, to, dur) { g.gain.setValueAtTime(from, at); g.gain.linearRampToValueAtTime(to, at + dur); }
  return {
    ctx, loaded,
    unlock() { return ctx.resume(); },
    get started() { return t0 !== null; },
    start() {
      t0 = ctx.currentTime + 0.12;
      const fans = ctx.createGain(); fans.connect(ctx.destination); ramp(fans, t0, 0, 1, 2);
      play('fans', t0, { loop: true, gain: fans });
      for (const v of VO) play(v.id, t0 + v.cue - 0.06);
      play('wipe', t0 + 2); play('fan', t0 + 12); play('tick', t0 + 29);
      const g = ctx.createGain(); g.connect(ctx.destination); g.gain.setValueAtTime(1, t0 + 39.5); g.gain.linearRampToValueAtTime(0, t0 + 40);
      play('tick', t0 + 35, { gain: g, stopAt: t0 + 40.05 });                 // second tick run cut to 5 s (mix v001)
      play('wobble', t0 + 86);
    },
    /** FLUSH at ms on the experience clock: fan, gurgle and one sound per station */
    flush(ms) { const at = t0 + ms / 1000; for (const [k, dt] of FLUSH_SFX) play(k, at + dt); },
    ui() { play('ui', ctx.currentTime + 0.01); },
    now() { return t0 === null ? 0 : Math.max(0, (ctx.currentTime - t0) * 1000); },
    stop() { for (const s of sources) { try { s.stop(); } catch (e) {} } sources = []; t0 = null; },
    durations() { const d = {}; for (const k in buf) d[k] = +buf[k].duration.toFixed(3); return d; },
  };
}
