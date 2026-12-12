// AR5 CRUMB · "Hunt the crumbs" (85 s) · built on the AR4 engine (pure timeline, script clock, page clip, HTML hairline labels,
// MindAR on page 35). Script: 03_SCRIPTS/AR05_CRUMB_Hunt_The_Crumbs.md. No PLACE IN ROOM (not in the AR5 script).
// Scene units: metres. The printed page p.29 lies flat on y = 0 (300 x 240 mm), top of the page toward -Z, reader at +Z.
// Approved models (2026-12-08): hardware v001 (Forma) + food v001 (Blender), both REAL size in one page-29 frame (glTF: page plane
// y = 0, reader +Z), shown here at x0.5 in `stage`; CRUMB letters v001 (amber, 15 mm cap, real size on the page).
// Crumbs: ~40 game crumbs + 22 before the game + 3 off the sandwich, 3 instanced shapes. A crumb's position is a pure function of
// the script time and the moment it was caught (state.caught), so the frame tests are deterministic.
// The script clock runs straight through the 25 s game and HOLDS once, at 1:20, for COULD YOU? (no answer in 8 s = it moves on).
// ?ar=0 on-screen without camera · ?fake=1 test clock (window.__ar05.fakeT = real ms, no audio; auto-catches about 3 in 4 crumbs)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createAudio, VO } from './ar05_audio.js';

// ---------- constants ----------
const AMBER = new THREE.Color('#ffb020');
const PAGE_W = 0.30, PAGE_D = 0.24;
const SC = 0.5;                                          // approved models are real size; the page-29 frame is 0.60 x 0.48 m -> the 30 x 24 cm page
const LET_X = { L_C: -0.0444, L_R: -0.0233, L_U: -0.0027, L_M: 0.021, L_B: 0.0444 };   // from make_verb_letters.py
const LET_AT = new THREE.Vector3(0, 0.002, 0.01);
const T_GAME = 35000, T_END = 60000, T_FADE = 68000, T_Q = 80000, T_CARD = 85000;
const QS = new URLSearchParams(location.search);
const FAKE = QS.get('fake') === '1';
const Q_WAIT = FAKE ? 1200 : 8000;
const deg = THREE.MathUtils.degToRad;
const F = (x, y, z) => new THREE.Vector3(x, z, -y);     // Forma/Blender frame (Z up, reader -Y) -> glTF/stage frame (Y up, reader +Z)

// ---------- math helpers ----------
const clamp01 = x => Math.min(1, Math.max(0, x));
const k = (t, a, b) => clamp01((t - a) / (b - a));
const easeInOut = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const easeOut = x => 1 - Math.pow(1 - x, 3);
const bump2 = (t, a, b) => (t <= a || t >= b) ? 0 : Math.pow(Math.sin(Math.PI * (t - a) / (b - a)), 2);
let seed = 29; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---------- pure timeline ----------
export function stateAt(t) {
  const S = {};
  // 0:00-0:10 CRUMB letters lift 1-3 cm, spread 4 cm, slow tumble; amber glow; 0:10-0:12.5 they scatter and fade
  S.letRise = easeOut(k(t, 300, 3200)); S.letOut = easeInOut(k(t, 10000, 12500)); S.letters = 1 - S.letOut;
  S.glow = easeInOut(k(t, 200, 2500)) * (1 - easeInOut(k(t, 9500, 12500)));
  // 0:10-0:14 vent + switches rise out of the page; tortilla, pouch, bread fade in floating
  S.hwRise = easeOut(k(t, 10000, 12500)); S.foodIn = easeOut(k(t, 10500, 14000));
  // 0:16 bread sheds, faint amber flow lines to the vent; airflow until the game ends
  S.flow = easeInOut(k(t, 16000, 18000)) * (1 - easeInOut(k(t, T_END, T_FADE)));
  // 0:17-0:34 labels
  S.labels = easeOut(k(t, 17000, 18500)) * (1 - k(t, 33500, 34500));
  // 0:35 nozzle rises; CATCH THE CRUMBS for 25 s
  S.nozzle = easeOut(k(t, 34000, 35500));
  S.game = t >= T_GAME && t < T_END; S.left = Math.max(0, T_END - t);
  S.tally = t >= T_END && t < T_FADE;
  S.fieldnote = t >= T_END && t < T_FADE ? 'tortillas' : '';
  // 1:08 bread fades; CASE FILE card slides up; the sandwich floats beside it, shedding three crumbs
  S.breadOut = easeInOut(k(t, T_FADE, T_FADE + 2000));
  S.stuckOut = easeInOut(k(t, T_FADE, T_FADE + 1500));
  S.sandwich = easeOut(k(t, T_FADE + 300, T_FADE + 2500));
  S.casefile = t >= T_FADE + 500 && t < T_Q;
  S.q = t >= T_Q && t < T_CARD;
  S.card = t >= T_CARD;
  S.bob = t;
  return S;
}

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.localClippingEnabled = true;
const PAGE_CLIP = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#000000');
const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 10);
const CAM0 = new THREE.Vector3(0.0, 0.31, 0.37), CAM_AT = new THREE.Vector3(0.0, 0.055, -0.025);
camera.position.copy(CAM0); camera.lookAt(CAM_AT);
const CAM = QS.get('cam');

scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const lights = new THREE.Group(); scene.add(lights);
lights.add(new THREE.HemisphereLight('#fff4e6', '#120c04', 0.7));
const key = new THREE.DirectionalLight('#fff1dc', 2.0); key.position.set(-0.4, 0.8, 0.5); lights.add(key);   // warm cabin light from above-left
const rim = new THREE.DirectionalLight('#ffd9a0', 0.7); rim.position.set(0.5, 0.3, -0.5); lights.add(rim);

const pageTex = new THREE.TextureLoader().load('./assets/ar05/wys_ar05_page_p29_v001.png');
pageTex.colorSpace = THREE.SRGBColorSpace; pageTex.anisotropy = 4;
const page = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W, PAGE_D), new THREE.MeshBasicMaterial({ map: pageTex, toneMapped: false }));
page.rotation.x = -Math.PI / 2;
const worldRoot = new THREE.Group(); worldRoot.add(page); scene.add(worldRoot);
const clipMat = (m) => { m.clippingPlanes = PAGE_CLIP; return m; };
const sprite = (stops, size) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => r.addColorStop(o, col)); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size); return s; };
// amber glow under the letters (0:00-0:10)
const glow = sprite([[0, 'rgba(255,176,32,0.55)'], [0.35, 'rgba(255,150,20,0.22)'], [1, 'rgba(255,120,0,0)']], 0.20); glow.position.set(0, 0.012, 0.01); worldRoot.add(glow);
const glowLight = new THREE.PointLight('#ffb020', 0, 0.25, 2); glowLight.position.set(0, 0.04, 0.03); worldRoot.add(glowLight);

// ---------- models ----------
const gl = new GLTFLoader();
const parts = {};
const stage = new THREE.Group(); stage.scale.setScalar(SC); worldRoot.add(stage);   // the approved page-29 frame, x0.5
const letG = new THREE.Group(); letG.position.copy(LET_AT); worldRoot.add(letG);
const prepMats = (root, transparent = false) => root.traverse(o => { if (o.isMesh) { o.material = clipMat(o.material.clone()); if (transparent) o.material.transparent = true; } });
// re-pivot a set of baked-in-place parts about their joint bbox centre, so they can float / turn on the spot
function pivotGroup(parent, objs) {
  const bb = new THREE.Box3(); for (const o of objs) bb.expandByObject(o);
  const c = bb.getCenter(new THREE.Vector3()); const g = new THREE.Group(); g.position.copy(c); parent.add(g);
  for (const o of objs) { o.position.sub(c); g.add(o); } g.userData.base = c.clone(); return g;
}
const modelsLoaded = Promise.all([
  gl.loadAsync('./assets/ar05/wys_ar05_hardware_v001.glb'), gl.loadAsync('./assets/ar05/wys_ar05_food_v001.glb'),
  gl.loadAsync('./assets/ar05/wys_ar05_crumb_letters_v001.glb'),
]).then(([h, f, l]) => {
  const hw = h.scene; prepMats(hw); stage.add(hw); stage.updateMatrixWorld(true);
  const by = (root, n) => root.getObjectByName(n);
  parts.vent = pivotGroup(hw, [by(hw, 'vent_grille'), by(hw, 'vent_plenum')]);
  parts.sw = pivotGroup(hw, [by(hw, 'switch_panel'), by(hw, 'switch_toggles'), by(hw, 'switch_leds')]);
  parts.pouch = pivotGroup(hw, [by(hw, 'food_pouch'), by(hw, 'pouch_port'), by(hw, 'pouch_label')]);
  // nozzle tip = the nozzle vertex furthest along its aim (toward the page centre); measured BEFORE re-pivoting (Forma bakes parts in place)
  { const m = by(hw, 'vac_nozzle'); const pos = m.geometry.attributes.position, d = F(0.22, 0.13, 0.03).normalize(), v = new THREE.Vector3(); let best = -1e9;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrix); const s = v.dot(d); if (s > best) { best = s; parts.nozzleTip = v.clone(); } } }
  parts.nozzle = pivotGroup(hw, [by(hw, 'vac_nozzle')]);
  by(hw, 'switch_leds').traverse(o => { if (o.isMesh) parts.ledMat = o.material; });
  const food = f.scene; prepMats(food); stage.add(food);
  parts.tortilla = by(food, 'tortilla'); parts.bread = by(food, 'bread_slice'); parts.sandwich = by(food, 'sandwich');
  parts.bread.traverse(o => { if (o.isMesh) { o.material.transparent = true; } });
  for (const n of ['tortilla', 'bread', 'sandwich']) parts[n].userData.base = parts[n].position.clone(), parts[n].userData.rot = parts[n].rotation.clone();
  for (const n of ['vent', 'sw', 'pouch', 'nozzle']) parts[n].userData.rot = parts[n].rotation.clone();
  parts.sandwich.userData.front = new THREE.Vector3(-0.13, 0.30, 0.0);    // stage frame: floats up front for the CASE FILE
  // letters: amber, lying on the page, top toward -Z; each on its own pivot
  const lt = l.scene; lt.traverse(o => { if (o.isMesh) { o.material = clipMat(o.material.clone()); o.material.transparent = true; o.material.emissive = AMBER.clone(); o.material.emissiveIntensity = 0.35; } });
  parts.letters = [];
  for (const n of Object.keys(LET_X)) { const o = lt.getObjectByName(n); if (!o) continue; o.position.set(0, 0, 0); const g = new THREE.Group(); g.position.x = LET_X[n]; g.add(o); letG.add(g); parts.letters.push(g); }
  buildCrumbs(); buildFlow();
  return { hwParts: hw.children.length, food: ['tortilla', 'bread', 'sandwich'].map(n => !!parts[n]), letters: parts.letters.length, crumbs: CR.length,
    nozzleTip: parts.nozzleTip.toArray().map(v => +v.toFixed(3)) };
});

// ---------- crumbs ----------
const BREAD_C = F(0.05, 0.10, 0.25);
const VENT_C = F(0.27, 0.02, 0.12), VENT_N = F(-0.819, -0.574, 0), VENT_W = F(-0.574, 0.819, 0);
const ventPoint = (u, s) => VENT_C.clone().addScaledVector(VENT_N, 0.008).addScaledVector(VENT_W, u).add(F(0, 0, s));
const swPoint = (j) => F(0.046 + 0.036 * j, 0.207, 0.097);
const CR = [];
const N_PRE = 22, N_GAME = 40;
for (let i = 0; i < N_PRE + N_GAME + 3; i++) {
  const game = i >= N_PRE && i < N_PRE + N_GAME, sand = i >= N_PRE + N_GAME, gi = i - N_PRE;
  const c = { i, game, sand, shape: i % 3, size: 0.014 + 0.005 * rnd(), axis: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), spin: 0.004 + 0.006 * rnd(),
    off: new THREE.Vector3((rnd() - 0.5) * 0.09, (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.06), wob: 2 + 2 * rnd(), wobA: 0.006 + 0.008 * rnd(), side: rnd() - 0.5 };
  if (sand) { c.spawn = T_FADE + 2500 + (i - N_PRE - N_GAME) * 2000; c.dur = 9000; c.to = 'drift'; }
  else if (game) { c.spawn = T_GAME + 400 + gi * 490; c.dur = 4600 + 600 * rnd(); c.to = [2, 6, 9].includes(gi % 10) ? 'sw' : 'vent'; }
  else { c.spawn = 16500 + i * 800; c.dur = 3800 + 1000 * rnd(); c.to = i % 4 === 1 ? 'sw' : 'vent'; }
  c.end = c.to === 'vent' ? ventPoint((rnd() - 0.5) * 0.09, -0.09 + 0.018 * Math.floor(rnd() * 11)) : c.to === 'sw' ? swPoint(Math.floor(rnd() * 4)) : null;
  c.arrive = c.spawn + c.dur;
  CR.push(c);
}
const breadAt = (t, out) => out.copy(BREAD_C).add(_bob(t, 0.9, 0.008));
const _bobv = new THREE.Vector3();
function _bob(t, ph, a) { return _bobv.set(0.4 * a * Math.sin(t / 2300 + ph * 2), a * Math.sin(t / 1700 + ph), 0.4 * a * Math.cos(t / 2900 + ph)); }
const _s0 = new THREE.Vector3(), _mid = new THREE.Vector3(), _q = new THREE.Vector3();
// pure: position (stage frame) of crumb c at script time t if it was never caught; returns null before it exists
function flightPos(c, t, out) {
  if (t < c.spawn) return null;
  if (c.sand) {                                          // three crumbs drift off the sandwich, slowly, outward
    const sw = parts.sandwich; const u = (t - c.spawn) / c.dur;
    out.copy(sw.position).add(_q.set(0.03 + 0.10 * u * (c.side + 0.6), 0.01 + 0.03 * u + 0.004 * Math.sin(u * 9), 0.02 * Math.sin(c.side * 9) + 0.02 * u)); return out;
  }
  breadAt(c.spawn, _s0).add(c.off);
  const u = Math.min(1, (t - c.spawn) / c.dur), s = Math.pow(u, 1.35);   // the air current pulls harder near the vent
  _mid.addVectors(_s0, c.end).multiplyScalar(0.5); _mid.y += 0.05; _mid.x += 0.06 * c.side;
  const a = 1 - s; out.set(a * a * _s0.x + 2 * a * s * _mid.x + s * s * c.end.x, a * a * _s0.y + 2 * a * s * _mid.y + s * s * c.end.y, a * a * _s0.z + 2 * a * s * _mid.z + s * s * c.end.z);
  out.y += c.wobA * Math.sin(u * Math.PI * c.wob) * (1 - u); out.x += 0.5 * c.wobA * Math.cos(u * Math.PI * c.wob) * (1 - u);
  return out;
}
const _cp0 = new THREE.Vector3();
// pure: full crumb state at t given the catch time (or undefined)
function crumbAt(c, t, tc, out) {
  if (t < c.spawn) return { vis: 0 };
  if (tc !== undefined && t >= tc) {                     // caught: streaks into the nozzle in 0.22 s
    const v = (t - tc) / 220; if (v >= 1) return { vis: 0, caught: true };
    flightPos(c, tc, _cp0); out.lerpVectors(_cp0, parts.nozzleTip, v * v); return { vis: 1 - 0.6 * v, caught: true, streak: true };
  }
  if (c.sand) { if (t > c.spawn + c.dur) return { vis: 0 }; flightPos(c, t, out); return { vis: 1 }; }
  if (t < c.arrive) { flightPos(c, t, out); return { vis: 1, flying: true }; }
  out.copy(c.end);
  if (!c.game) { const v = (t - c.arrive) / 300; return v >= 1 ? { vis: 0 } : { vis: 1 - v }; }   // before the game: swallowed by the vent / bounces off
  return { vis: 1 - 0.999 * stateAt(t).stuckOut, stuck: c.to };                                   // game: lodged in the grille / stuck on a switch
}

let crumbMeshes = [];
function buildCrumbs() {
  const geos = [new THREE.IcosahedronGeometry(0.5, 0), new THREE.DodecahedronGeometry(0.5, 0), new THREE.OctahedronGeometry(0.55, 0)];
  geos[0].scale(1, 0.7, 0.85); geos[1].scale(0.8, 1, 0.6); geos[2].scale(1.1, 0.6, 0.8);
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, emissive: AMBER.clone(), emissiveIntensity: 0.28 });
  const outl = new THREE.MeshBasicMaterial({ color: '#1a0f02', side: THREE.BackSide });
  crumbMeshes = geos.map((g, s) => { const n = CR.filter(c => c.shape === s).length; const m = new THREE.InstancedMesh(g, clipMat(mat.clone()), n);
    const o = new THREE.InstancedMesh(g.clone().scale(1.45, 1.45, 1.45), clipMat(outl.clone()), n); o.instanceMatrix = m.instanceMatrix; o.frustumCulled = false; stage.add(o);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.userData.list = CR.filter(c => c.shape === s);
    for (let j = 0; j < n; j++) m.setColorAt(j, new THREE.Color('#f0c47a')); stage.add(m); return m; });
}
const _M = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _P = new THREE.Vector3(), _S = new THREE.Vector3(), _col = new THREE.Color();
const COL_FLY = new THREE.Color('#f0c47a'), COL_STUCK = new THREE.Color('#ffb020'), COL_SW = new THREE.Color('#ff7a1a');
function applyCrumbs(t) {
  for (const m of crumbMeshes) {
    m.userData.list.forEach((c, j) => {
      const st = crumbAt(c, t, state.caught.get(c.i), _P);
      const sz = st.vis > 0.001 ? c.size * (st.streak ? Math.max(0.25, st.vis) : st.vis) : 0;
      _Q.setFromAxisAngle(c.axis, (t - c.spawn) * c.spin * 0.001 * (st.stuck ? 0 : 1) + c.i);
      _M.compose(_P, _Q, _S.set(sz, sz, sz)); m.setMatrixAt(j, _M);
      m.setColorAt(j, st.stuck === 'vent' ? COL_STUCK : st.stuck === 'sw' ? COL_SW : COL_FLY);
    });
    m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
  }
}

// faint amber flow lines: bread -> vent on the air current
const flow = [];
function buildFlow() {
  for (let n = 0; n < 4; n++) {
    const a = BREAD_C.clone().add(new THREE.Vector3(0.02 * n - 0.03, -0.01 * n, 0.015 * n)), b = ventPoint(-0.03 + 0.02 * n, -0.06 + 0.04 * n);
    const m = a.clone().add(b).multiplyScalar(0.5).add(new THREE.Vector3(0.02 * (n - 1.5), 0.05, 0.02));
    const pts = new THREE.QuadraticBezierCurve3(a, m, b).getPoints(32);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: '#ffb020', dashSize: 0.012, gapSize: 0.01, transparent: true, opacity: 0 }));
    line.computeLineDistances(); stage.add(line); flow.push(line);
  }
}

// ---------- apply state -> scene ----------
const _a = new THREE.Vector3();
function floatObj(o, t, ph, amp, spin, S) {
  o.position.copy(o.userData.base).add(_bob(t, ph, amp));
  o.rotation.set(o.userData.rot.x + 0.12 * Math.sin(t / 3100 + ph), o.userData.rot.y + spin * t + 0.15 * Math.sin(t / 4000 + ph), o.userData.rot.z + 0.08 * Math.sin(t / 3700 + 2 * ph));
}
function apply(S, t) {
  // letters + glow
  glow.material.opacity = S.glow; glowLight.intensity = 0.06 * S.glow;
  letG.visible = S.letters > 0.002;
  if (parts.letters) parts.letters.forEach((g, i) => {
    const h = [0.3, 0.9, 0.1, 1.0, 0.55][i], sgn = i - 2, base = Object.values(LET_X)[i];
    g.position.set(base * (1 + 0.9 * S.letRise * 0.5) + 0.004 * sgn * S.letRise + 0.05 * sgn * S.letOut, 0.01 * S.letRise * (1 + 2 * h) + 0.03 * S.letOut, -0.004 * S.letRise * h);
    g.rotation.set(deg(68) * S.letRise + 0.25 * Math.sin(t / 2600 + i * 1.7) * S.letRise + 1.2 * S.letOut * (h - 0.5), 0.35 * Math.sin(t / 3300 + i) * S.letRise + 1.5 * S.letOut * sgn * 0.3, 0.12 * Math.sin(t / 2900 + i * 2.3) * S.letRise);
    g.children[0].traverse(o => { if (o.isMesh) o.material.opacity = S.letters; });
  });
  if (!parts.vent) return;
  // vent + switches rise out of the page (clipped by it); food floats in, each on its own slow drift
  const rise = -0.30 * (1 - S.hwRise);
  for (const n of ['vent', 'sw']) { const p = parts[n]; p.position.copy(p.userData.base); p.position.y += rise; p.visible = S.hwRise > 0.001; }
  parts.nozzle.position.copy(parts.nozzle.userData.base); parts.nozzle.position.y += -0.30 * (1 - S.nozzle); parts.nozzle.visible = S.nozzle > 0.001;
  const fs = Math.max(0.0001, S.foodIn);
  floatObj(parts.pouch, t, 0.3, 0.008, 0, S); parts.pouch.scale.setScalar(fs); parts.pouch.visible = S.foodIn > 0.001;
  floatObj(parts.tortilla, t, 1.7, 0.010, 0, S); parts.tortilla.scale.setScalar(fs); parts.tortilla.visible = S.foodIn > 0.001;
  floatObj(parts.bread, t, 0.9, 0.008, 0.00012, S); parts.bread.scale.setScalar(fs * (1 - 0.7 * S.breadOut)); parts.bread.position.y += 0.08 * S.breadOut;
  parts.bread.visible = S.foodIn > 0.001 && S.breadOut < 0.999; parts.bread.traverse(o => { if (o.isMesh) { o.material.opacity = 1 - S.breadOut; o.material.depthWrite = S.breadOut < 0.01; } });
  // sandwich: hidden until the CASE FILE, then floats up front
  const sw = parts.sandwich; sw.visible = S.sandwich > 0.001;
  if (sw.visible) { sw.position.copy(sw.userData.front).add(_bob(t, 2.2, 0.008)); sw.position.y -= 0.12 * (1 - S.sandwich); sw.scale.setScalar(1.15 * Math.max(0.0001, S.sandwich));
    sw.rotation.set(deg(50) + 0.1 * Math.sin(t / 2700), deg(10) + 0.0002 * t, deg(-15) + 0.08 * Math.sin(t / 3100)); }
  // switch LEDs flicker for 0.7 s whenever a crumb lands on the switches
  let fl = 0; for (const c of CR) if (c.game && c.to === 'sw' && !state.caught.has(c.i) && t >= c.arrive && t < c.arrive + 700) fl = 1;
  parts.ledMat.emissiveIntensity = fl ? (Math.sin(t / 23) > 0 ? 2.2 : 0.1) : 1;
  for (const L of flow) L.material.opacity = 0.35 * S.flow;
  applyCrumbs(t);
}

// ---------- labels (HTML + SVG hairlines) ----------
const LABS = [
  { id: 'tortilla', text: 'TORTILLA', obj: 'tortilla', dx: 70, dy: 40 },
  { id: 'pouch', text: 'POUCH', obj: 'pouch', dx: -90, dy: -40 },
  { id: 'bread', text: 'BREAD (NOT ALLOWED)', obj: 'bread', dx: -70, dy: -70 },
  { id: 'vent', text: 'AIR VENT', obj: 'vent', dx: 40, dy: -115 },
  { id: 'switches', text: 'SWITCHES', obj: 'sw', dx: 60, dy: -30 },
];
const svg = document.getElementById('hair');
for (const L of LABS) {
  L.d = document.createElement('div'); L.d.className = 'lab'; L.d.textContent = L.text; document.getElementById('labels').appendChild(L.d);
  L.line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); L.dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); L.dot.setAttribute('r', 2.5);
  svg.appendChild(L.line); svg.appendChild(L.dot); L.state = {};
}
const _v = new THREE.Vector3(), _bb = new THREE.Box3();
function updateLabels(S, hidden) {
  const cam = r3.camera, rect = r3.renderer.domElement.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
  for (const L of LABS) {
    const on = !hidden && S.labels > 0.01 && parts[L.obj];
    if (on) { _bb.setFromObject(parts[L.obj]); _bb.getCenter(_v); _v.y = _bb.max.y; _v.project(cam); }
    const ok = on && _v.z < 1;
    const ax = rect.left + (_v.x + 1) / 2 * rect.width, ay = rect.top + (1 - _v.y) / 2 * rect.height;
    const bw = L.d.offsetWidth, bh = L.d.offsetHeight;
    let x = ax + L.dx - (L.dx < 0 ? bw : 0), y = ay + L.dy - bh / 2;
    x = Math.min(W - 4 - bw, Math.max(4, x)); y = Math.min(H - 70 - bh, Math.max(54, y));
    const lx = L.dx < 0 ? x + bw : x, ly = y + bh / 2, e = S.labels;
    L.line.setAttribute('x1', ax); L.line.setAttribute('y1', ay); L.line.setAttribute('x2', ax + (lx - ax) * e); L.line.setAttribute('y2', ay + (ly - ay) * e);
    L.dot.setAttribute('cx', ax); L.dot.setAttribute('cy', ay);
    L.line.style.opacity = L.dot.style.opacity = ok ? 1 : 0; L.d.style.opacity = ok ? clamp01(e * 1.5 - 0.5) : 0;
    L.d.style.transform = `translate(${x}px, ${y}px)`;
    L.state = { shown: ok && e > 0.6, x: Math.round(x), y: Math.round(y), w: bw, h: bh, ax: Math.round(ax), ay: Math.round(ay) };
  }
}

// ---------- resize / camera / clip ----------
let pull = 1;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); pull = Math.max(1, 0.85 / camera.aspect) ** 1.05;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();
const _cpos = new THREE.Vector3();
function placeCamera() {
  if (state.ar) return;
  if (CAM === 'top') { camera.position.set(0, 0.7, 0.02); camera.lookAt(0, 0, -0.02); return; }
  _cpos.copy(CAM0).sub(CAM_AT).multiplyScalar(pull).add(CAM_AT); camera.position.copy(_cpos); camera.lookAt(CAM_AT);
}
const _n = new THREE.Vector3(), _p = new THREE.Vector3();
function updateClip() { worldRoot.updateMatrixWorld(true); _n.set(0, 1, 0).transformDirection(worldRoot.matrixWorld); worldRoot.getWorldPosition(_p); PAGE_CLIP[0].setFromNormalAndCoplanarPoint(_n, _p); }

// ---------- experience ----------
const $ = (id) => document.getElementById(id);
const AR_WANTED = !FAKE && QS.get('ar') !== '0';
const FN = { tortillas: ['FIELD NOTES · TORTILLAS', '1985', 'Tortillas first flew in 1985 on shuttle mission STS-61-B, thanks to Mexican payload specialist Rodolfo Neri Vela. They barely crumble. They have stayed on the menu ever since.'] };
const NOTES = [{ a: 300, b: 5500, text: '13:30 GMT · ORBIT 06', mono: true }];
const state = { phase: 'loading', ar: false, tracking: false, t: 0, lastR: 0, caught: new Map(), answer: null, qR: null, played: new Set(), sfx: new Set(), startRt: 0, taps: 0, hits: 0 };
const audio = FAKE ? null : createAudio('./assets/ar05/audio/');
let r3 = { renderer, scene, camera };
const textAt = (list, t) => { for (const c of list) if (t >= c.a && t < c.b) return c; return null; };
function setText(id, txt) { const el = $(id); if (!el) return; if (txt && el.textContent !== txt) el.textContent = txt; el.classList.toggle('on', !!txt); }
function status(msg) { setText('status', msg || ''); }
function rawMs() { if (FAKE) return window.__ar05.fakeT || 0; return audio.started ? audio.now() : 0; }
const caps = VO.map(v => ({ a: v.cue * 1000, b: (v.cue + v.dur + 0.4) * 1000, text: v.text }));
function tally(t) {
  let caught = 0, vent = 0, sw = 0;
  for (const c of CR) { if (!c.game) continue; if (state.caught.has(c.i)) caught++; else if (t >= c.arrive) { if (c.to === 'vent') vent++; else sw++; } }
  return { caught, vent, sw };
}

// the script clock: straight through, one hold at COULD YOU?
function advance(r) {
  const dt = Math.min(1000, Math.max(0, r - state.lastR)); state.lastR = r;
  if (state.phase !== 'running') return;
  let t = state.t;
  if (t < T_Q) t = Math.min(T_Q, t + dt);
  else if (!state.answer) { if (state.qR === null) state.qR = r; t = T_Q; if (r - state.qR >= Q_WAIT) answer('skip'); }
  else t += dt;
  // test clock: catch about 3 crumbs in 4, a beat after they leave the bread
  if (FAKE && t >= T_GAME && t < T_END) for (const c of CR) if (c.game && !state.caught.has(c.i) && c.i % 4 !== 3 && t >= c.spawn + 900 + (c.i % 5) * 300 && t < c.arrive) state.caught.set(c.i, t);
  state.t = t;
}
function answer(a) { if (state.answer) return; state.answer = a; $('q-wrap').hidden = true; if (audio && a !== 'skip') audio.ui(); }
function beginTimeline() { if (state.phase === 'running') return; if (audio) audio.start(); state.phase = 'running';
  Object.assign(state, { t: 0, lastR: rawMs(), answer: null, qR: null, taps: 0, hits: 0 }); state.caught.clear(); state.played.clear(); state.sfx.clear(); }

// CATCH THE CRUMBS: a tap catches the nearest flying crumb within ~44 px of the finger
const _sp = new THREE.Vector3();
function crumbScreen(i) {
  const c = CR[i], st = crumbAt(c, state.t, state.caught.get(c.i), _sp); if (!st.vis) return null;
  stage.localToWorld(_sp); _sp.project(r3.camera); const rect = r3.renderer.domElement.getBoundingClientRect();
  return { x: rect.left + (_sp.x + 1) / 2 * rect.width, y: rect.top + (1 - _sp.y) / 2 * rect.height, flying: !!st.flying };
}
function catchAt(x, y) {
  const t = state.t; if (state.phase !== 'running' || t < T_GAME || t >= T_END || (state.ar && !state.tracking)) return null;
  state.taps++; let best = null, bd = 44 * 44;
  for (const c of CR) { if (!c.game || state.caught.has(c.i) || t < c.spawn + 120 || t >= c.arrive) continue;
    const s = crumbScreen(c.i); if (!s) continue; const d = (s.x - x) ** 2 + (s.y - y) ** 2; if (d < bd) { bd = d; best = c; } }
  if (best) { state.caught.set(best.i, t); state.hits++; if (audio) audio.cue('vac', 0); }
  return best ? best.i : null;
}
window.addEventListener('pointerdown', (e) => { if (e.target.closest && e.target.closest('button')) return; catchAt(e.clientX, e.clientY); });

function fmt(ms) { const s = Math.ceil(ms / 1000); return `0:${String(s).padStart(2, '0')}`; }
function tick() {
  const r = rawMs(); advance(r); const t = state.t;
  const S = stateAt(t);
  if (state.phase === 'running') {
    for (const v of VO) if (!state.played.has(v.id) && t >= v.cue * 1000) { state.played.add(v.id); if (audio && t < v.cue * 1000 + 1500) audio.cue(v.id, 0); }
    const once = (id, at, fn) => { if (!state.sfx.has(id) && t >= at) { state.sfx.add(id); if (audio && t < at + 1500) fn(); } };
    once('air-on', 16000, () => audio.airflow(true)); once('air-off', T_END, () => audio.airflow(false)); once('paper', T_FADE + 500, () => audio.cue('paper', 0));
    for (const c of CR) if (c.game && !state.caught.has(c.i)) once('hit' + c.i, c.arrive, () => audio.cue(c.to === 'vent' ? 'tick' : 'buzz', 0));
    setText('caption', (textAt(caps, t) || {}).text || '');
    const n = textAt(NOTES, t); setText('note', n ? n.text : ''); $('note').classList.toggle('mono', !!(n && n.mono));
    const T = tally(t);
    $('game').classList.toggle('on', S.game || S.tally);
    if (S.game) { setText('game-h', 'CATCH THE CRUMBS'); setText('game-t', fmt(S.left)); setText('game-sub', `TAP THE CRUMBS · CAUGHT ${T.caught}`); $('game-t').hidden = false; }
    else if (S.tally) { setText('game-h', `CAUGHT ${T.caught}`); $('game-t').hidden = true; setText('game-sub', `IN THE VENT ${T.vent} · IN THE SWITCHES ${T.sw}`); }
    $('casefile').classList.toggle('on', S.casefile);
    $('q-wrap').hidden = !(S.q && !state.answer);
    if (S.card && $('card').hidden) {
      const best = Math.max(T.caught, +(localStorage.getItem('wys_ar05_best') || 0)); try { localStorage.setItem('wys_ar05_best', best); } catch (e) {}
      $('card-k').textContent = `CAUGHT ${T.caught} · IN THE VENT ${T.vent} · IN THE SWITCHES ${T.sw}`;
      $('card-p').textContent = T.vent + T.sw === 0 ? 'Not one crumb got away. Best so far: ' + best + '.' : `Every crumb you missed is still up there somewhere. Best so far: ${best}.`;
    }
    $('card').hidden = !S.card;
  }
  const fn = FN[S.fieldnote]; if (fn) { setText('fn-tag', fn[0]); setText('fn-fig', fn[1]); setText('fn-body', fn[2]); } $('fieldnote').classList.toggle('on', !!fn);
  apply(S, t); placeCamera(); updateClip(); r3.renderer.render(r3.scene, r3.camera);
  updateLabels(S, state.ar && !state.tracking);
  Object.assign(window.__ar05, { last: S, t, raw: r });
}
function loop() { tick(); requestAnimationFrame(loop); }

async function startAR() {
  const { MindARThree } = await import('mindar-image-three');
  const mindar = new MindARThree({ container: $('ar'), imageTargetSrc: './assets/ar05/wys_ar05_target_p35_11x9in_v001.mind',
    uiLoading: 'no', uiScanning: 'no', uiError: 'no', filterMinCF: 0.0001, filterBeta: 0.001 });
  const R = mindar.renderer;
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.localClippingEnabled = true;
  mindar.scene.add(lights);
  const anchor = mindar.addAnchor(0);
  worldRoot.rotation.set(Math.PI / 2, 0, 0); worldRoot.scale.setScalar(1 / PAGE_W); page.visible = false;
  anchor.group.add(worldRoot);
  anchor.onTargetFound = () => { state.tracking = true; status(''); if (state.phase !== 'running') beginTimeline(); };
  anchor.onTargetLost = () => { state.tracking = false; status('Point the camera at page 35'); };
  status('Point the camera at page 35');
  await mindar.start(); arCam = mindar;
  renderer.domElement.style.display = 'none';
  mindar.scene.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture;
  r3 = { renderer: R, scene: mindar.scene, camera: mindar.camera }; state.ar = true;
}
async function onStart() {
  $('start').hidden = true; await audio.unlock(); audio.ui();
  if (AR_WANTED) {
    try { await startAR(); return; }
    catch (e) { console.warn('AR unavailable, playing on screen', e); state.arError = String(e); status('No camera available, so lunch plays on screen.'); setTimeout(() => status(''), 4000); }
  }
  beginTimeline();
}
function restart() {
  if (audio) audio.stop();
  $('card').hidden = true; $('q-wrap').hidden = true; state.phase = 'idle';
  if (!state.ar || state.tracking) beginTimeline(); else status('Point the camera at page 35');
}

window.__ar05 = { ready: false, fake: FAKE, state, stateAt, fakeT: 0, last: null, t: 0, programs: () => renderer.info.programs.length,
  tris: () => renderer.info.render.triangles, calls: () => renderer.info.render.calls, start: () => onStart(), tick: () => tick(), parts: () => parts,
  labels: () => LABS.map(L => ({ id: L.id, ...L.state })), crumbScreen, catchAt, tally: () => tally(state.t), answer, crumbs: CR,
  missingAudio: () => audio ? audio.missing : null };
$('start-btn').addEventListener('click', onStart);
$('q-yes').addEventListener('click', () => answer('could')); $('q-no').addEventListener('click', () => answer('couldnt'));
$('restart').addEventListener('click', restart);
$('exit').addEventListener('click', () => { if (audio) audio.stop(); $('card').hidden = true; state.phase = 'idle'; status('Back to the page. Orbit 07 is at 15:00.'); });

Promise.all([modelsLoaded, audio ? audio.loaded : null]).then(([mi]) => {
  renderer.compile(scene, camera);
  for (const t of [2000, 12000, 20000, 40000, 62000, 72000]) { apply(stateAt(t), t); updateClip(); renderer.render(scene, camera); }
  apply(stateAt(0), 0);
  window.__ar05.info = { ...mi, programsAfterPrewarm: renderer.info.programs.length };
  window.__ar05.ready = true; state.startRt = performance.now();
  if (FAKE) { $('start').hidden = true; beginTimeline(); }
  else { state.phase = 'idle'; $('start-btn').disabled = false; $('start-btn').textContent = 'TAP TO START'; }
  if (!FAKE) requestAnimationFrame(loop); else tick();
}).catch((e) => { window.__ar05 && (window.__ar05.error = String(e)); console.error(e); const b = $('start-btn'); if (b) b.textContent = 'Could not load: ' + e.message; });

// ---------- SKIP TO 3D MODEL: skip the lesson -> the cabin table at real size -> PLACE IN ROOM -> photo with the phone's own AR camera ----------
let roomLoad = null;
function preloadRoom() { if (!roomLoad) roomLoad = import('https://cdn.jsdelivr.net/npm/@google/model-viewer@3.5.0/dist/model-viewer.min.js').catch(e => { state.roomError = String(e); }); return roomLoad; }
// iOS Quick Look / Android Scene Viewer cannot start AR while this page still holds the camera.
let arCam = null;
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function pauseCamera() { if (arCam && !arCam._wysPaused) { try { arCam.stop(); arCam._wysPaused = true; } catch (e) { console.warn('camera pause', e); } } }
async function resumeCamera() { if (arCam && arCam._wysPaused) { arCam._wysPaused = false; try { await arCam.start(); } catch (e) { console.warn('camera resume', e); } } }
let skipped = false;
async function skipTo3D() {
  skipped = true; $('start').hidden = true;
  const mv = $('room-mv'); $('room').hidden = false; state.roomOpen = true;
  $('room-place').hidden = true; $('room-hint').textContent = 'Loading the 3D model…';
  await preloadRoom();
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/ar05/wys_ar05_room_v001.glb');
  try { await mv.updateComplete; } catch (e) {}
  const canAR = !!mv.canActivateAR;
  $('room-place').hidden = !canAR;
  $('room-hint').textContent = !canAR ? 'Drag to turn it. Room placement needs a phone with AR.'
    : IS_IOS ? 'Drag to turn it. Tap PLACE IN ROOM, point at a table, then the white shutter button takes a photo with it.'
    : 'Drag to turn it. Tap PLACE IN ROOM, point at a table, then take a screenshot for a photo with it.';
}
function closeRoom() { $('room').hidden = true; state.roomOpen = false; resumeCamera(); if (skipped) { skipped = false; $('start').hidden = false; } }
$('skip-btn').addEventListener('click', skipTo3D);
$('room-place').addEventListener('click', () => { pauseCamera(); $('room-mv').activateAR(); });
$('room-close').addEventListener('click', closeRoom);
