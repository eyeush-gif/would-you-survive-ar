// AR7 GROW · "Don't drown it" (~95-105 s) · built on the AR6 engine (script clock, HTML hairline labels, MindAR on page 45,
// model-viewer PLACE IN ROOM). Script: 03_SCRIPTS/AR07_GROW_Dont_Drown_It.md.
// Approved assets (2026-12-09): Veggie chamber v001 (Forma, real size 38 x 33 x 43 cm, shown x0.5 on the page), red romaine lettuce
// v001 (Blender, 5 stage meshes day 0/7/14/21/28 + harvest_leaf, same frame as the chamber), GROW letters v001 (magenta, G 1.0 -> W 2.2),
// page-37 target v001. Roots and the water bubble are built here in code (MCQ 2026-12-09).
// Scene units: metres. Page p.37 lies flat on y = 0 (300 x 240 mm), top of the page toward -Z, reader at +Z.
// Chamber-local units = the GLB's (real metres, glTF y-up); chamberRoot scales them by CH_S = 0.5.
// Clock: the script clock t runs straight through 0-35 s; from 0:35 the CARE GAME is event-driven (water level w, growth stage),
// and everything after HARVEST runs on t - H (H = the moment the reader harvests, or the auto-harvest).
// ?ar=0 on-screen without camera · ?fake=1 test clock (window.__ar07.fakeT = real ms, no audio)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createAudio, VO } from './ar07_audio.js';

// ---------- constants ----------
const PAGE_W = 0.30, PAGE_D = 0.24, CH_S = 0.5;
const MAG = new THREE.Color('#ff55d9');
const LX = [-0.0665, -0.0407, -0.0059, 0.047], LY = [0.0078, 0.0102, 0.0136, 0.0165], LN = ['L_G', 'L_R', 'L_O', 'L_W'];   // grow_letters_layout_v001.json
const SEAT = new THREE.Vector3(0, 0.089, -0.005);                 // chamber_anchors_v001.json plant_seat (Forma) -> glTF
const CUT = new THREE.Vector3(0, 0.066, 0.035);                   // pillow_2 cut-away front
const SY_AXIS = new THREE.Vector3(-0.4638, -0.2697, -0.8439).normalize(), SY_TRAVEL = 0.07;
const T_RISE_A = 10000, T_RISE_B = 14000, T_LED = 12000, T_GAME = 35000, T_FIELD_A = 65000, T_FIELD_B = 75000, T_HARVEST_MIN = 75000;
const STAGE_MS = 8000, TRANS_MS = 1500, W_DRY = 0.30, W_DROWN = 0.72, TAP = 0.30, DRINK = 0.022 / 1000;
const AUTO_DRY_MS = 2000, AUTO_FIRST_MS = 5000, DROWN_RETRY_MS = 7000, HARVEST_AUTO_MS = 4000;
const H_N6 = 3000, H_ZUC_A = 13500, H_Q = 18500, H_Q_TIMEOUT = 8000;
const STG = ['lettuce_s0', 'lettuce_s1', 'lettuce_s2', 'lettuce_s3', 'lettuce_s4'];
const QS = new URLSearchParams(location.search);
const FAKE = QS.get('fake') === '1';

// ---------- math helpers ----------
const clamp01 = x => Math.min(1, Math.max(0, x));
const k = (t, a, b) => clamp01((t - a) / (b - a));
const easeInOut = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const easeOut = x => 1 - Math.pow(1 - x, 3);
const easeOutBack = x => { const c = 1.4; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const approach = (v, goal, dt, ms) => v + (goal - v) * (1 - Math.exp(-dt / ms));
// deterministic random for the roots (same roots every run)
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

// ---------- pure timeline (0-35 s; the game takes over after) ----------
export function stateAt(t) {
  const S = {};
  S.glow = easeOut(k(t, 0, 800));
  S.letterIn = [0, 1, 2, 3].map(i => easeOut(k(t, 600 + i * 650, 1500 + i * 650)));
  S.letterOut = easeInOut(k(t, 8500, 10500));
  S.rise = easeInOut(k(t, T_RISE_A, T_RISE_B));
  // LEDs flicker on 12.0-13.4 s, then steady
  S.led = t < T_LED ? 0 : t > 13400 ? 1 : ([0, 1, 0.2, 1, 0, 0.7, 1][Math.floor((t - T_LED) / 200)] ?? 1);
  S.roots0 = easeInOut(k(t, 15000, 30000));                        // seedling roots wander out before the game
  S.game = t >= T_GAME;
  return S;
}

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#000000');
const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 10);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const lights = new THREE.Group(); scene.add(lights);
const hemi = new THREE.HemisphereLight('#ffffff', '#1a1020', 0.6); lights.add(hemi);
const keyL = new THREE.DirectionalLight('#ffffff', 1.2); keyL.position.set(0.6, 1.2, 1.0); lights.add(keyL);

const pageTex = new THREE.TextureLoader().load('./assets/ar07/wys_ar07_page_p37_v001.png');
pageTex.colorSpace = THREE.SRGBColorSpace; pageTex.anisotropy = 4;
const page = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W, PAGE_D), new THREE.MeshBasicMaterial({ map: pageTex, toneMapped: false }));
page.rotation.x = -Math.PI / 2;
const worldRoot = new THREE.Group(); worldRoot.add(page); scene.add(worldRoot);
const sprite = (stops, size) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => r.addColorStop(o, col)); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size); return s; };
// grow-lamp glow pulsing up off the page (magenta; white under white light)
const pageGlow = sprite([[0, 'rgba(255,255,255,0.6)'], [0.4, 'rgba(255,255,255,0.22)'], [1, 'rgba(255,255,255,0)']], 0.30);
pageGlow.material.color.copy(MAG); pageGlow.position.set(0, 0.01, 0.02); worldRoot.add(pageGlow);

// ---------- GROW letters ----------
const gl = new GLTFLoader();
const letters = [];
const lettersLoaded = gl.loadAsync('./assets/ar07/wys_ar07_grow_letters_v001.glb').then(g => {
  LN.forEach((n, i) => { const o = g.scene.getObjectByName(n); if (!o) return; o.position.set(0, 0, 0); o.rotation.set(Math.PI / 2, 0, 0);
    o.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.transparent = true; } });
    const grp = new THREE.Group(); grp.add(o); worldRoot.add(grp); letters.push(grp); });
  return { letters: letters.length };
});

// ---------- the chamber + lettuce ----------
const chamberRoot = new THREE.Group(); worldRoot.add(chamberRoot);
const parts = { leds: {}, stages: [], matsOrig: new Map() };
const growLights = { red: new THREE.PointLight(0xff2040, 0, 0, 0), blue: new THREE.PointLight(0x3050ff, 0, 0, 0), white: new THREE.PointLight(0xffffff, 0, 0, 0) };
for (const l of Object.values(growLights)) { l.position.set(0, 0.33, 0); chamberRoot.add(l); }
const innerGlow = sprite([[0, 'rgba(255,255,255,0.55)'], [0.45, 'rgba(255,255,255,0.18)'], [1, 'rgba(255,255,255,0)']], 0.42);
innerGlow.position.set(0, 0.22, 0); innerGlow.renderOrder = 1; chamberRoot.add(innerGlow);
const _bb = new THREE.Box3(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const localBox = (o) => { chamberRoot.updateMatrixWorld(true); _bb.setFromObject(o); const inv = new THREE.Matrix4().copy(chamberRoot.matrixWorld).invert(); return _bb.clone().applyMatrix4(inv); };

const chamberLoaded = gl.loadAsync('./assets/ar07/wys_ar07_chamber_v001.glb').then(g => {
  chamberRoot.add(g.scene); parts.chamber = g.scene;
  g.scene.traverse(o => { if (!o.isMesh) return; const m = o.material;
    if (m.name === 'led_red') parts.leds.red = o; if (m.name === 'led_blue') parts.leds.blue = o;
    if (m.name === 'bellows_film' || m.name === 'syringe_clear') { m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; o.renderOrder = m.name === 'bellows_film' ? 3 : 4; } });
  parts.plunger = g.scene.getObjectByName('syringe_plunger'); parts.p0 = parts.plunger.position.clone();
  const names = ['light_bank', 'pillow_1', 'pillow_2', 'pillow_3', 'base'];
  for (const n of names) parts[n] = g.scene.getObjectByName(n);
  const lb = localBox(parts.light_bank), p1 = localBox(parts.pillow_1), p3 = localBox(parts.pillow_3), p2 = localBox(parts.pillow_2), ba = localBox(parts.base);
  parts.anchors = {
    led: new THREE.Vector3((lb.min.x + lb.max.x) / 2 - 0.06, lb.min.y, lb.max.z - 0.02),
    pillow: (p3.max.x > p1.max.x ? p3 : p1).getCenter(new THREE.Vector3()).setY((p3.max.x > p1.max.x ? p3 : p1).max.y),
    roots: CUT.clone(),
    meter: new THREE.Vector3(0, ba.min.y, ba.max.z),
  };
  parts.p2box = p2; const full = localBox(g.scene);
  return { chamberBox: [full.min.toArray(), full.max.toArray()].map(a => a.map(x => +x.toFixed(3))), pillow2: [p2.min.toArray(), p2.max.toArray()].map(a => a.map(x => +x.toFixed(3))) };
});
const lettuceLoaded = gl.loadAsync('./assets/ar07/wys_ar07_lettuce_v001.glb').then(g => {
  const src = g.scene; src.updateMatrixWorld(true);
  STG.forEach((n) => { const o = src.getObjectByName(n); const pivot = new THREE.Group(); pivot.position.copy(SEAT); chamberRoot.add(pivot);
    o.removeFromParent(); o.position.sub(SEAT); pivot.add(o); pivot.visible = false; parts.stages.push(pivot); });
  // the harvest leaf: re-centred on its own middle so it can turn as it floats
  const lf = src.getObjectByName('harvest_leaf'); lf.removeFromParent(); lf.geometry.computeBoundingBox();
  const c = lf.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(lf.matrix);
  lf.geometry = lf.geometry.clone(); lf.geometry.translate(...lf.geometry.boundingBox.getCenter(new THREE.Vector3()).negate().toArray());
  lf.position.set(0, 0, 0); const lp = new THREE.Group(); lp.position.copy(c); lp.add(lf); lp.userData.c0 = c.clone(); chamberRoot.add(lp); parts.leaf = lp;
  let tris = 0;
  [...parts.stages, lp].forEach(p => p.traverse(o => { if (o.isMesh) { o.material.side = THREE.DoubleSide; tris += o.geometry.index.count / 3;
    if (!parts.matsOrig.has(o.material)) parts.matsOrig.set(o.material, o.material.color.clone()); } }));
  return { lettuceTris: Math.round(tris), stages: parts.stages.length };
});

// ---------- roots (code): wandering tubes, sideways and up, inside the cut-away pillow ----------
// drawn X-ray style (no depth test) so they read through the opaque pillow, like a cut-away drawing
const rootMat = new THREE.MeshStandardMaterial({ color: '#f2ead2', roughness: 0.6, emissive: '#3a2a20', emissiveIntensity: 0.25, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
const ROOT_LIGHT = new THREE.Color('#f2ead2'), ROOT_DARK = new THREE.Color('#2b1a10');
function buildRoots(box) {
  const lo = box.min.clone().addScalar(0.006), hi = box.max.clone().addScalar(-0.006); hi.y = box.max.y + 0.007; lo.z = Math.max(lo.z, SEAT.z - 0.02);
  const g = new THREE.Group(); g.name = 'roots'; const ends = [];
  for (let r = 0; r < 8; r++) {
    const p = SEAT.clone().add(new THREE.Vector3(0, -0.012, 0.006)); const pts = [p.clone()];
    const a0 = (r / 8) * Math.PI * 2 + rnd() * 0.6;
    let dir = new THREE.Vector3(Math.cos(a0), -0.35, Math.sin(a0) * 0.8 + 0.35).normalize();
    for (let s = 0; s < 22; s++) {
      // wander: random turns, a pull sideways and (after the first bends) upward; bounce off the pillow walls
      dir.add(new THREE.Vector3((rnd() - 0.5) * 0.9, (rnd() - 0.35) * 0.7 + (s > 5 ? 0.12 : -0.05), (rnd() - 0.5) * 0.9)).normalize();
      const step = 0.0048 * (1 - s / 34); p.addScaledVector(dir, step);
      for (const ax of ['x', 'y', 'z']) { if (p[ax] < lo[ax]) { p[ax] = lo[ax]; dir[ax] = Math.abs(dir[ax]); } if (p[ax] > hi[ax]) { p[ax] = hi[ax]; dir[ax] = -Math.abs(dir[ax]); } }
      pts.push(p.clone());
    }
    const curve = new THREE.CatmullRomCurve3(pts); const geo = new THREE.TubeGeometry(curve, 66, 0.0017 * (r % 3 === 0 ? 1.4 : 1), 5, false);
    const m = new THREE.Mesh(geo, rootMat); m.renderOrder = 6; m.userData.n = geo.index.count; geo.setDrawRange(0, 0); g.add(m); ends.push(pts[pts.length - 1]);
  }
  const c = new THREE.Vector3(); ends.forEach(e => c.add(e)); c.add(SEAT).divideScalar(ends.length + 1); c.y = Math.min(c.y, SEAT.y - 0.01);
  g.userData.centre = c; return g;
}
// water bubble: clear, wobbling; grows with every WATER tap, swallows the roots when it drowns them
const bubbleMat = new THREE.MeshStandardMaterial({ color: '#cfeeff', transparent: true, opacity: 0.34, roughness: 0.03, metalness: 0.0, envMapIntensity: 2.2, depthWrite: false });
const bubbleRim = new THREE.MeshBasicMaterial({ color: '#9fdcff', transparent: true, opacity: 0.18, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending });
const bubble = new THREE.Group(); const bIn = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), bubbleMat), bRim = new THREE.Mesh(new THREE.SphereGeometry(1.08, 32, 20), bubbleRim);
bIn.renderOrder = 2; bRim.renderOrder = 2; bubble.add(bIn, bRim); bubble.visible = false;
const partsReady = Promise.all([chamberLoaded, lettuceLoaded]).then(([ci, li]) => {
  parts.roots = buildRoots(parts.p2box); chamberRoot.add(parts.roots); chamberRoot.add(bubble); bubble.position.copy(parts.roots.userData.centre);
  return { ...ci, ...li };
});

// ---------- light: red + blue (magenta) <-> white ----------
const C_WHITE = new THREE.Color('#ffffff'), C_HEMI_M = new THREE.Color('#ff3cc8'), C_GROUND_M = new THREE.Color('#2a0020'), C_GROUND_W = new THREE.Color('#1a1020'), C_KEY_M = new THREE.Color('#ff6ad5');
const C_LED_R = new THREE.Color('#ff1030'), C_LED_B = new THREE.Color('#2040ff');
function applyLight(lm, lo) {
  const m = lm * lo, w = (1 - lm) * lo;
  growLights.red.intensity = 1.7 * m; growLights.blue.intensity = 0.8 * m; growLights.white.intensity = 0.9 * w;
  hemi.color.copy(C_WHITE).lerp(C_HEMI_M, m); hemi.groundColor.copy(C_GROUND_W).lerp(C_GROUND_M, m); hemi.intensity = 0.6 + 0.5 * m;
  keyL.color.copy(C_WHITE).lerp(C_KEY_M, m); keyL.intensity = 1.2 - 0.7 * m;
  const L = parts.leds;
  if (L.red) { L.red.material.emissive.copy(C_WHITE).lerp(C_LED_R, lm); L.red.material.color.copy(L.red.material.emissive); L.red.material.emissiveIntensity = 0.05 + 1.4 * lo; }
  if (L.blue) { L.blue.material.emissive.copy(C_WHITE).lerp(C_LED_B, lm); L.blue.material.color.copy(L.blue.material.emissive); L.blue.material.emissiveIntensity = 0.05 + 1.4 * lo; }
  pageGlow.material.color.copy(C_WHITE).lerp(MAG, lm);
  innerGlow.material.color.copy(MAG); innerGlow.material.opacity = 0.55 * m;
}

// ---------- state ----------
const state = { phase: 'loading', ar: false, tracking: false, t: 0, lastR: 0, played: new Set(), sfx: new Set(), userScale: 1, userYaw: 0, roomOpen: false };
function freshGame() {
  return { on: false, w: 0.12, stage: 0, p: 0, trans: null, drowned: false, drownT: 0, dryFor: 0, taps: 0, drowns: 0, retries: 0, autoWaters: 0,
    grown: false, grownT: 0, H: null, harvestBy: '', press: -1e9, wob: 0, lm: 1, lightGoal: 1, lightT: -1e9, lightToggles: 0,
    rootLen: 0, rootDark: 0, droop: 0, bubbleR: 0, capDyn: null, answer: null, answerT: 0, cardT: null, log: [] };
}
let G = freshGame();
const audio = FAKE ? null : createAudio('./assets/ar07/audio/');
const sfx = (k) => { if (audio) audio.cue(k, 0); };

// ---------- the care game ----------
function water(src = 'tap') {
  const t = state.t; if (!G.on || G.drowned || G.grown || state.phase !== 'running' || (state.ar && !state.tracking)) return false;
  if (src === 'auto') { G.w = Math.max(G.w, 0.6); G.autoWaters++; } else { G.w += TAP; G.taps++; }
  G.press = t; G.wob = 1; G.dryFor = 0; sfx('syringe'); setTimeout(() => sfx('wobble'), 250);
  G.log.push([Math.round(t), 'water-' + src, +G.w.toFixed(2)]);
  if (G.w >= W_DROWN) { G.drowned = true; G.drownT = t; G.drowns++; G.capDyn = { a: t + 700, b: t + 700 + (VO[4].dur + 0.4) * 1000, text: VO[4].text, id: 'n5' }; sfx('glug'); G.log.push([Math.round(t), 'drown']); }
  return true;
}
function tryAgain(src = 'tap') {
  if (!G.drowned) return false; G.drowned = false; G.p = 0; G.trans = null; G.w = 0.45; G.dryFor = 0; G.retries++;
  if (audio && src === 'tap') audio.ui(); G.log.push([Math.round(state.t), 'try-again-' + src, G.stage]); return true;
}
function toggleLight() {
  if (!G.on || G.H !== null) return false; G.lightGoal = G.lightGoal ? 0 : 1; G.lightT = state.t; G.lightToggles++; sfx('light'); return true;
}
function harvest(src = 'tap') {
  if (!G.grown || G.H !== null) return false; G.H = state.t; G.harvestBy = src; sfx('snap'); if (src === 'tap' && audio) audio.ui();
  G.capDyn = { a: G.H + H_N6, b: G.H + H_N6 + (VO[5].dur + 0.4) * 1000, text: VO[5].text, id: 'n6' }; G.log.push([Math.round(state.t), 'harvest-' + src]); return true;
}
function answer(a) { if (G.answer || G.H === null) return; G.answer = a; G.answerT = state.t; if (audio && a !== 'skip') audio.ui(); }
function advanceGame(t, dt) {
  if (t < T_GAME) return;
  if (!G.on) { G.on = true; G.dryFor = AUTO_DRY_MS - AUTO_FIRST_MS; G.log.push([Math.round(t), 'game-on']); }
  if (!G.drowned && !G.grown) G.w = Math.max(0, G.w - DRINK * dt);
  if (G.drowned) { if (t - G.drownT >= DROWN_RETRY_MS) tryAgain('auto'); }
  else if (G.grown) { if (G.H === null && t >= Math.max(G.grownT + HARVEST_AUTO_MS, T_HARVEST_MIN)) harvest('auto'); }
  else {
    if (G.trans && t - G.trans.t0 >= TRANS_MS) G.trans = null;
    const zone = G.w < W_DRY ? 'dry' : 'good';
    if (zone === 'good' && !G.trans) {
      G.p += dt / STAGE_MS;
      if (G.p >= 1) { G.p = 0; G.stage++; G.trans = { from: G.stage - 1, to: G.stage, t0: t }; sfx('grow'); G.log.push([Math.round(t), 'stage', G.stage]);
        if (G.stage >= 4) { G.grown = true; G.grownT = t; } }
    }
    if (zone === 'dry') { G.dryFor += dt; if (G.dryFor >= AUTO_DRY_MS) water('auto'); } else G.dryFor = 0;
  }
  if (G.H !== null && !G.answer && t >= G.H + H_Q + H_Q_TIMEOUT) answer('skip');
  if (G.answer && G.cardT === null && t >= G.answerT + 600) G.cardT = t;
}
const zoneOf = (w) => w < W_DRY ? 0 : w < W_DROWN ? 1 : 2;
const dayOf = () => G.grown ? 28 : Math.min(28, 7 * G.stage + Math.floor(7 * G.p));

// ---------- apply state -> scene ----------
const _cam = new THREE.Vector3(), _tgt = new THREE.Vector3();
function apply(S, t, dt) {
  // glow + letters
  const lo = S.led;
  pageGlow.material.opacity = S.glow * (0.55 + 0.45 * Math.sin(t / 380)) * (1 - 0.55 * S.rise) + 0.35 * lo;
  pageGlow.scale.setScalar(0.30 + 0.06 * S.rise);
  letters.forEach((grp, i) => { const e = S.letterIn[i], o = S.letterOut;
    grp.visible = e * (1 - o) > 0.003;
    grp.position.set(LX[i], 0.012 + LY[i] + 0.03 * e + 0.003 * Math.sin(t / 900 + i * 1.1) * e - 0.03 * (1 - e) + 0.05 * o, 0.06);
    grp.scale.setScalar(Math.max(0.001, 0.25 + 0.75 * e)); grp.children[0].traverse(m => { if (m.isMesh) m.material.opacity = e * (1 - o); }); });
  // light mix (0.5 s crossfade)
  G.lm = approach(G.lm, G.lightGoal, dt, 170);
  applyLight(G.lm, lo);
  if (!parts.roots) return;
  // chamber rises from the page
  const r = S.rise; chamberRoot.visible = r > 0.001;
  chamberRoot.scale.setScalar(CH_S * Math.max(0.001, 0.06 + 0.94 * easeOutBack(r)) * state.userScale);
  chamberRoot.rotation.y = -0.9 * (1 - r);
  // syringe: push in 0.45 s, back 0.6 s
  const pt = t - G.press, sv = pt < 0 ? 0 : pt < 450 ? easeOut(pt / 450) : pt < 1050 ? 1 - easeInOut((pt - 450) / 600) : 0;
  parts.plunger.position.copy(parts.p0).addScaledVector(SY_AXIS, SY_TRAVEL * sv);
  // droop when dry, darken when drowned
  const dry = G.on && !G.drowned && !G.grown && G.w < W_DRY;
  G.droop = approach(G.droop, dry ? 1 : G.drowned ? 0.7 : 0, dt, 450);
  G.rootDark = approach(G.rootDark, G.drowned ? 1 : 0, dt, 450);
  rootMat.color.copy(ROOT_LIGHT).lerp(ROOT_DARK, G.rootDark); rootMat.emissiveIntensity = 0.25 * (1 - G.rootDark);
  for (const [m, c0] of parts.matsOrig) m.color.copy(c0).multiplyScalar(1 - 0.55 * G.rootDark);
  // lettuce stage morph: the next stage grows out of the last (1.5 s)
  const breathe = 1 + 0.018 * Math.sin(t / 1100);
  parts.stages.forEach((p, i) => {
    let vis = i === G.stage, s = 1;
    if (G.trans) { const e = k(t, G.trans.t0, G.trans.t0 + TRANS_MS);
      if (i === G.trans.to) s = 0.55 + 0.45 * easeOutBack(e);
      if (i === G.trans.from) { vis = e < 0.55; s = 1 + 0.08 * e; } }
    p.visible = vis && r > 0.05;
    p.scale.set(s * breathe * (1 + 0.04 * G.droop), s * breathe * (1 - 0.16 * G.droop), s * breathe * (1 + 0.04 * G.droop));
    p.rotation.x = 0.07 * G.droop;
  });
  // the harvest leaf: part of the day-28 head until HARVEST, then floats toward the camera, turning slowly
  const lf = parts.leaf, c0 = lf.userData.c0;
  lf.visible = G.stage >= 4 && (!G.trans || G.H !== null || k(t, G.trans.t0, G.trans.t0 + TRANS_MS) > 0.5) && r > 0.05;
  if (G.H === null) { lf.position.copy(c0); lf.rotation.set(0, 0, 0); lf.scale.setScalar(parts.stages[4].scale.x); }
  else {
    const e = easeInOut(k(t, G.H, G.H + 5000)), cam = r3.camera; cam.updateMatrixWorld(); cam.getWorldPosition(_cam); chamberRoot.worldToLocal(_cam);
    _tgt.copy(c0).lerp(_cam, 0.24); _tgt.y += 0.05; _tgt.x += 0.07;
    lf.position.copy(c0).lerp(_tgt, e); lf.position.y += 0.008 * Math.sin((t - G.H) / 700) * e;
    lf.rotation.set(-0.5 * e + 0.15 * Math.sin((t - G.H) / 1300) * e, (t - G.H) / 2600 * e, 0.2 * e); lf.scale.setScalar(1);
  }
  // roots: wander out 15-30 s, then lengthen with each stage
  const goal = !G.on ? 0.32 * S.roots0 : 0.32 + 0.68 * Math.min(1, (G.stage + G.p) / 4);
  G.rootLen = approach(G.rootLen, goal, dt, G.on ? 500 : 60);
  parts.roots.visible = r > 0.3;
  parts.roots.children.forEach((m, i) => { const f = clamp01(G.rootLen * (1.08 - 0.05 * (i % 4))); m.geometry.setDrawRange(0, Math.floor(m.userData.n * f / 30) * 30); });
  // water bubble around the roots
  G.wob = Math.max(0, G.wob - dt / 2200);
  const goalR = !G.on || G.H !== null ? 0 : G.drowned ? 0.062 : 0.012 + 0.046 * Math.min(1, G.w);
  G.bubbleR = approach(G.bubbleR, goalR, dt, G.drowned ? 300 : 220);
  bubble.visible = G.bubbleR > 0.004 && r > 0.5;
  const wa = 0.06 + 0.16 * G.wob + (G.drowned ? 0.05 : 0), ph = t / 260;
  bubble.scale.set(G.bubbleR * (1 + wa * Math.sin(ph)), G.bubbleR * (1 + wa * Math.sin(ph + 2.1)), G.bubbleR * (1 + wa * Math.sin(ph + 4.2)));
  bubbleMat.opacity = G.drowned ? 0.5 : 0.34; bubbleMat.color.set(G.drowned ? '#9fc8e8' : '#cfeeff');
}

// ---------- labels (HTML + SVG hairlines) ----------
const LABS = [
  { id: 'led', text: 'RED + BLUE LEDs', a: 15500, b: 31000, dx: -46, dy: -46 },
  { id: 'pillow', text: 'PLANT PILLOW', a: 18000, b: 31000, dx: 46, dy: 40 },
  { id: 'roots', text: 'ROOTS', a: 21000, b: 31000, dx: -46, dy: 52 },
];
const svg = document.getElementById('hair');
for (const L of LABS) {
  L.d = document.createElement('div'); L.d.className = 'lab'; L.d.textContent = L.text; document.getElementById('labels').appendChild(L.d);
  L.line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); L.dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); L.dot.setAttribute('r', 5);
  svg.appendChild(L.line); svg.appendChild(L.dot); L.e = 0; L.state = {};
}
function screenOf(local) { _v.copy(local); chamberRoot.localToWorld(_v); _v.project(r3.camera); const rc = r3.renderer.domElement.getBoundingClientRect();
  return { x: rc.left + (_v.x + 1) / 2 * rc.width, y: rc.top + (1 - _v.y) / 2 * rc.height, ok: _v.z < 1 }; }
function updateLabels(t, hidden, dt) {
  const W = window.innerWidth, H = window.innerHeight;
  for (const L of LABS) {
    const on = !!parts.anchors && t >= L.a && t < L.b && !hidden;
    L.e = clamp01(L.e + (on ? 1 : -1) * dt / 300);
    if (!parts.anchors) continue;
    const a = screenOf(parts.anchors[L.id]); const ok = a.ok && L.e > 0.01;
    const bw = L.d.offsetWidth, bh = L.d.offsetHeight;
    let x = a.x + L.dx - (L.dx < 0 ? bw : 0), y = a.y + L.dy - bh / 2;
    x = Math.min(W - 4 - bw, Math.max(4, x)); y = Math.min(H - 150 - bh, Math.max(60, y));
    const lx = L.dx < 0 ? x + bw : x, ly = y + bh / 2, e = L.e;
    L.line.setAttribute('x1', a.x); L.line.setAttribute('y1', a.y); L.line.setAttribute('x2', a.x + (lx - a.x) * e); L.line.setAttribute('y2', a.y + (ly - a.y) * e);
    L.dot.setAttribute('cx', a.x); L.dot.setAttribute('cy', a.y);
    L.line.style.opacity = ok ? 1 : 0; L.dot.style.opacity = ok ? 1 : 0; L.d.style.opacity = ok ? clamp01(e * 1.5 - 0.5) : 0;
    L.d.style.transform = `translate(${x}px, ${y}px)`;
    L.state = { text: L.text, shown: ok && e > 0.6, x: Math.round(x), y: Math.round(y), w: bw, h: bh, ax: Math.round(a.x), ay: Math.round(a.y) };
  }
}
// the water meter hangs under the chamber (follows it on screen; clamped above the buttons)
function updateMeter(show) {
  const m = $('meter'); m.classList.toggle('on', show); if (!parts.anchors) return;
  const W = window.innerWidth, H = window.innerHeight, a = screenOf(parts.anchors.meter), mw = m.offsetWidth, mh = m.offsetHeight;
  const x = Math.min(W - 8 - mw, Math.max(8, a.x - mw / 2)), y = Math.min(H - 136 - mh, Math.max(70, a.y + 10));
  m.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  $('mk').style.left = (100 * Math.min(1, G.w)).toFixed(1) + '%';
  const z = G.drowned ? 2 : zoneOf(G.w); for (let i = 0; i < 3; i++) $('zn' + i).classList.toggle('on', i === z);
  const d = 'DAY ' + dayOf(); if ($('day').textContent !== d) $('day').textContent = d;
  state.meter = { x: Math.round(x), y: Math.round(y), w: mw, h: mh, zone: ['DRY', 'GOOD', 'DROWNING'][z], day: dayOf() };
}

// ---------- resize / camera ----------
let pull = 1;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); pull = Math.max(1, 0.75 / camera.aspect);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();
const _cpos = new THREE.Vector3(), _cat = new THREE.Vector3(), _off = new THREE.Vector3();
function placeCamera(S, t) {
  if (state.ar) return;
  if (QS.get('cam') === 'top') { camera.position.set(0, 0.8, 0.02); camera.lookAt(0, 0, -0.02); return; }
  const r = S.rise;
  // care game: push in on the plant pillow, easing back out as the lettuce grows and for the harvest
  const gIn = easeInOut(k(t, T_GAME, T_GAME + 3000)) * (1 - 0.45 * Math.min(1, (G.stage + G.p) / 4)) * (G.H === null ? 1 : 1 - easeInOut(k(t, G.H, G.H + 2500)));
  // (pushed in, the camera sits under the light bank (19 cm up) and looks in through the clear bellows)
  _cat.set(0.018 * gIn, 0.025 + 0.09 * r - 0.06 * gIn, 0.01);
  _off.set(0, 0.29 - 0.20 * gIn, 0.40 + 0.10 * r - 0.22 * gIn);
  // the reader circles the chamber: a slow sway once it has risen (+ drag on screen)
  const yaw = 0.30 * Math.sin(Math.max(0, t - T_RISE_B) / 9000) * r * (1 - gIn) + 0.30 * gIn + state.userYaw;   // pushed in: from the front-right, so the syringe is in view
  _off.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  _cpos.copy(_off).multiplyScalar(pull).add(_cat); camera.position.copy(_cpos); camera.lookAt(_cat);
}

// ---------- experience ----------
const $ = (id) => document.getElementById(id);
const AR_WANTED = !FAKE && QS.get('ar') !== '0';
const NOTES = [
  { a: 300, b: 6000, text: '16:30 GMT · ORBIT 08', mono: true },
  { a: 24000, b: 31500, text: "Roots don't know which way is down up here. They wander." },
  { a: 35000, b: 39500, text: 'TAP WATER · KEEP IT IN THE GREEN', mono: true },
];
let r3 = { renderer, scene, camera };
const textAt = (list, t) => { for (const c of list) if (t >= c.a && t < c.b) return c; return null; };
function setText(id, txt) { const el = $(id); if (!el) return; if (txt && el.textContent !== txt) el.textContent = txt; el.classList.toggle('on', !!txt); }
function status(msg) { setText('status', msg || ''); }
function rawMs() { if (FAKE) return window.__ar07.fakeT || 0; return audio.started ? audio.now() : 0; }
const caps = VO.filter(v => v.cue !== null).map(v => ({ a: v.cue * 1000, b: (v.cue + v.dur + 0.4) * 1000, text: v.text, id: v.id }));
function noteAt(t) {
  if (G.H !== null) { const h = t - G.H; if (h >= H_ZUC_A && h < H_Q) return { text: 'In 2012 astronaut Don Pettit grew a zucchini on the station and wrote its diary online.' }; return null; }
  if (G.on && t - G.lightT < 4500) return { text: 'Plants use mostly red and blue light and reflect the green.' };
  if (G.drowned) return { text: 'DROWNING · THE ROOTS CAN’T BREATHE', mono: true };
  if (G.grown) return { text: 'DAY 28 · TAP HARVEST', mono: true };
  if (G.on && !G.lightToggles && t >= 50000 && t < 54500) return { text: 'TAP LIGHT TO SEE IT UNDER WHITE LIGHT', mono: true };
  return textAt(NOTES, t);
}

function advance(r) {
  const dt = Math.min(1000, Math.max(0, r - state.lastR)); state.lastR = r;
  if (state.phase !== 'running') return 0;
  state.t += dt; advanceGame(state.t, dt); return dt;
}
function beginTimeline() { if (state.phase === 'running') return; if (audio) audio.start(); state.phase = 'running';
  Object.assign(state, { t: 0, lastR: rawMs() }); G = freshGame(); window.__ar07.G = G; state.played.clear(); state.sfx.clear(); }

let lastRt = performance.now();
function tick() {
  const r = rawMs(); const dt = advance(r); const t = state.t;
  const S = stateAt(t);
  const running = state.phase === 'running', lost = state.ar && !state.tracking;
  if (running) {
    for (const v of caps) if (!state.played.has(v.id) && t >= v.a) { state.played.add(v.id); if (audio && t < v.a + 1500) audio.cue(v.id, 0); }
    if (G.capDyn && !state.played.has(G.capDyn.id + '@' + G.capDyn.a) && t >= G.capDyn.a) { state.played.add(G.capDyn.id + '@' + G.capDyn.a); if (audio) audio.cue(G.capDyn.id, 0); }
    if (!state.sfx.has('hum') && t >= T_LED) { state.sfx.add('hum'); if (audio) audio.hum(); }
    const dyn = G.capDyn && t >= G.capDyn.a && t < G.capDyn.b ? G.capDyn : null;
    setText('caption', (dyn || textAt(caps, t) || {}).text || '');
    const n = noteAt(t); setText('note', n ? n.text : ''); $('note').classList.toggle('mono', !!(n && n.mono));
    const play = G.on && G.H === null && !lost;
    $('ctl-wrap').hidden = !play;
    $('water').hidden = G.drowned || G.grown; $('again').hidden = !G.drowned; $('harvest').hidden = !G.grown;
    const lt = G.lightGoal ? 'LIGHT · WHITE' : 'LIGHT · RED + BLUE'; if ($('light').textContent !== lt) $('light').textContent = lt;
    $('light').classList.toggle('white', !G.lightGoal);
    $('fieldnote').classList.toggle('on', t >= T_FIELD_A && t < T_FIELD_B && G.H === null && !lost);
    $('q-wrap').hidden = !(G.H !== null && t >= G.H + H_Q && !G.answer) || lost;
    $('card').hidden = G.cardT === null;
    if (G.cardT !== null) { const pts = G.answer === 'yes' ? 'COULD YOU? 7 · +1 POINT' : G.answer === 'no' ? 'COULD YOU? 7 · NO POINT' : 'COULD YOU? 7 · SKIPPED';
      const kk = `HARVEST · DAY 28 · ${pts}`; if ($('card-k').textContent !== kk) $('card-k').textContent = kk; }
    if (t >= 40000) preloadRoom();
  }
  apply(S, t, FAKE ? Math.max(dt, 16) : Math.min(100, performance.now() - lastRt)); placeCamera(S, t);
  const R = r3.renderer; R.render(r3.scene, r3.camera);
  const now = performance.now(), ldt = FAKE ? Math.max(dt, 16) : now - lastRt; lastRt = now;
  updateLabels(t, lost, ldt); updateMeter(running && G.on && G.H === null && !lost);
  Object.assign(window.__ar07, { last: S, t, raw: r });
}
function loop() { tick(); requestAnimationFrame(loop); }

async function startAR() {
  const { MindARThree } = await import('mindar-image-three');
  const mindar = new MindARThree({ container: $('ar'), imageTargetSrc: './assets/ar07/wys_ar07_target_p45_11x9in_v001.mind',
    uiLoading: 'no', uiScanning: 'no', uiError: 'no', filterMinCF: 0.0001, filterBeta: 0.001 });
  const R = mindar.renderer;
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping;
  mindar.scene.add(lights);
  const anchor = mindar.addAnchor(0);
  worldRoot.rotation.set(Math.PI / 2, 0, 0); worldRoot.scale.setScalar(1 / PAGE_W); page.visible = false;
  anchor.group.add(worldRoot);
  anchor.onTargetFound = () => { state.tracking = true; status(''); if (state.phase !== 'running') beginTimeline(); };
  anchor.onTargetLost = () => { state.tracking = false; status('Point the camera at page 45'); };
  status('Point the camera at page 45');
  await mindar.start(); arCam = mindar;
  renderer.domElement.style.display = 'none';
  mindar.scene.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture;
  r3 = { renderer: R, scene: mindar.scene, camera: mindar.camera }; state.ar = true;
}
async function onStart() {
  $('start').hidden = true; await audio.unlock(); audio.ui();
  if (AR_WANTED) {
    try { await startAR(); return; }
    catch (e) { console.warn('AR unavailable, playing on screen', e); state.arError = String(e); status('No camera available, so the chamber grows on screen.'); setTimeout(() => status(''), 4000); }
  }
  beginTimeline();
}
function restart() {
  if (audio) audio.stop();
  $('card').hidden = true; state.phase = 'idle'; closeRoom();
  if (!state.ar || state.tracking) beginTimeline(); else status('Point the camera at page 45');
}

// pinch to resize the chamber (two fingers anywhere but the buttons); one finger drags round it when there is no camera
const ptrs = new Map(); let pinch0 = null, drag0 = null;
window.addEventListener('pointerdown', (e) => { if (e.target.closest && e.target.closest('button, model-viewer')) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 1) drag0 = { x: e.clientX, yaw: state.userYaw };
  if (ptrs.size === 2) { drag0 = null; const [a, b] = [...ptrs.values()]; pinch0 = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: state.userScale }; } });
window.addEventListener('pointermove', (e) => { if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 1 && drag0 && !state.ar) state.userYaw = drag0.yaw - (e.clientX - drag0.x) / 260;
  if (ptrs.size === 2 && pinch0) { const [a, b] = [...ptrs.values()]; state.userScale = Math.min(2.2, Math.max(0.6, pinch0.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.max(20, pinch0.d))); } });
const endPtr = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = null; if (!ptrs.size) drag0 = null; };
window.addEventListener('pointerup', endPtr); window.addEventListener('pointercancel', endPtr);

// PLACE IN ROOM: the chamber at real size (38 x 33 x 43 cm) on the desk, the day-28 lettuce inside
let roomLoad = null;
function preloadRoom() { if (!roomLoad) roomLoad = import('https://cdn.jsdelivr.net/npm/@google/model-viewer@3.5.0/dist/model-viewer.min.js').catch(e => { state.roomError = String(e); }); return roomLoad; }
// iOS Quick Look / Android Scene Viewer cannot start AR while this page still holds the camera:
// release the MindAR camera while the room view is open, restart it when the room view closes.
let arCam = null;
// iPhone/iPad: Quick Look opens the pre-built USDZ (ios-src) directly, so do not wait for the GLB.
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function pauseCamera() { if (arCam && !arCam._wysPaused) { try { arCam.stop(); arCam._wysPaused = true; } catch (e) { console.warn('camera pause', e); } } }
async function resumeCamera() { if (arCam && arCam._wysPaused) { arCam._wysPaused = false; try { await arCam.start(); } catch (e) { console.warn('camera resume', e); } } }
async function placeInRoom() {
  await preloadRoom();
  pauseCamera();
  $('room-hint').textContent = 'Opening AR…';
  const mv = $('room-mv'); $('room').hidden = false; state.roomOpen = true;
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/ar07/wys_ar07_room_v001.glb');
  try { await mv.updateComplete; } catch (e) {}
  if (mv.canActivateAR) { $('room-hint').textContent = 'Point at your desk. The chamber is real size: 38 cm wide, 43 cm tall.'; await new Promise(r => setTimeout(r, 300)); mv.activateAR(); }
  else $('room-hint').textContent = 'Drag to walk round the chamber. Desk placement needs a phone with AR.';
}
function closeRoom() { $('room').hidden = true; state.roomOpen = false; resumeCamera(); if (skipped) { skipped = false; $('start').hidden = false; } }

window.__ar07 = { ready: false, fake: FAKE, state, G, stateAt, fakeT: 0, last: null, t: 0, programs: () => renderer.info.programs.length,
  tris: () => renderer.info.render.triangles, calls: () => renderer.info.render.calls, start: () => onStart(), tick: () => tick(), parts: () => parts,
  labels: () => LABS.map(L => ({ id: L.id, ...L.state })), water, tryAgain, harvest, light: toggleLight, answer,
  game: () => ({ on: G.on, w: +G.w.toFixed(3), stage: G.stage, p: +G.p.toFixed(2), day: dayOf(), drowned: G.drowned, drowns: G.drowns, retries: G.retries, taps: G.taps,
    autoWaters: G.autoWaters, grown: G.grown, grownT: Math.round(G.grownT), H: G.H, harvestBy: G.harvestBy, lightGoal: G.lightGoal, lm: +G.lm.toFixed(2), answer: G.answer, cardT: G.cardT, log: G.log }),
  meter: () => state.meter, leafScreen: () => parts.leaf ? screenOf(parts.leaf.position) : null, leafLocal: () => parts.leaf ? parts.leaf.position.toArray().map(x => +x.toFixed(3)) : null,
  missingAudio: () => audio ? audio.missing : null };
$('start-btn').addEventListener('click', onStart);
$('water').addEventListener('click', () => water('tap'));
$('again').addEventListener('click', () => tryAgain('tap'));
$('harvest').addEventListener('click', () => harvest('tap'));
$('light').addEventListener('click', toggleLight);
$('q-yes').addEventListener('click', () => answer('yes')); $('q-no').addEventListener('click', () => answer('no'));
$('restart').addEventListener('click', restart);
$('exit').addEventListener('click', () => { if (audio) audio.stop(); $('card').hidden = true; state.phase = 'idle'; status('Back to the page. Orbit 09 is at 18:00.'); });
$('place2').addEventListener('click', placeInRoom); $('room-close').addEventListener('click', closeRoom);

Promise.all([lettersLoaded, partsReady, audio ? audio.loaded : null]).then(([li, pi]) => {
  // prewarm every shader: LEDs on, all stages + roots + bubble visible once
  G.on = true; G.w = 0.5; parts.stages.forEach(p => p.visible = true); renderer.compile(scene, camera);
  for (const t of [3000, 20000, 40000]) { const S = stateAt(t); apply(S, t, 16); parts.stages.forEach(p => p.visible = true); bubble.visible = true; placeCamera(S, t); renderer.render(scene, camera); }
  G = freshGame(); window.__ar07.G = G; apply(stateAt(0), 0, 16);
  window.__ar07.info = { ...li, ...pi, programsAfterPrewarm: renderer.info.programs.length };
  window.__ar07.ready = true;
  if (FAKE) { $('start').hidden = true; beginTimeline(); }
  else { state.phase = 'idle'; $('start-btn').disabled = false; $('start-btn').textContent = 'TAP TO START'; }
  if (!FAKE) requestAnimationFrame(loop); else tick();
}).catch((e) => { window.__ar07 && (window.__ar07.error = String(e)); console.error(e); const b = $('start-btn'); if (b) b.textContent = 'Could not load: ' + e.message; });

// ---------- SKIP TO 3D MODEL: skip the lesson -> the 3D model -> PLACE IN ROOM -> photo with the phone's own AR camera ----------
let skipped = false;
async function skipTo3D() {
  skipped = true; $('start').hidden = true;
  const mv = $('room-mv'); $('room').hidden = false; state.roomOpen = true;
  $('room-place').hidden = true; $('room-hint').textContent = 'Loading the 3D model…';
  await preloadRoom();
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/ar07/wys_ar07_room_v001.glb');
  try { await mv.updateComplete; } catch (e) {}
  const canAR = !!mv.canActivateAR;
  $('room-place').hidden = !canAR;
  $('room-hint').textContent = !canAR ? 'Drag to turn it. Room placement needs a phone with AR.'
    : IS_IOS ? 'Drag to turn it. Tap PLACE IN ROOM, then the white shutter button takes a photo with it.'
    : 'Drag to turn it. Tap PLACE IN ROOM, then take a screenshot for a photo with it.';
}
$('skip-btn').addEventListener('click', skipTo3D);
$('room-place').addEventListener('click', () => { pauseCamera(); $('room-mv').activateAR(); });
