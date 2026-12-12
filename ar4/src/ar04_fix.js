// AR4 FIX · "The bolt that leaves" (95 s) · built on the AR3 engine (pure timeline, holding script clock, page clip, HTML hairline labels,
// MindAR on page 29, model-viewer PLACE IN ROOM). Script: 03_SCRIPTS/AR04_FIX_The_Bolt_That_Leaves.md.
// Scene units: metres. The printed page p.21 lies flat on y = 0 (300 x 240 mm), top of the page toward -Z.
// Approved models (2026-12-08): EMU v001 (1.9 m, feet y = 0, front +Z), hardware v001 (same frame), Earth arc v001, FIX letters v001.
// The script clock HOLDS twice: at 0:46 until the bolt has been turned 3 times (drag round the bolt; after 10 s idle it turns itself,
// 0:46 -> 1:02 maps to turns 0 -> 3), and at 1:02 until CLIP IT / LET GO (no choice in 6 s = LET GO).
// ?ar=0 on-screen without camera · ?fake=1 test clock (window.__ar04.fakeT = real ms, no audio) · &branch=a|b · &auto=800 idle ms before auto-turn
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createAudio, VO } from './ar04_audio.js';
import { setupEarth } from './ar04_earth.js';

// ---------- constants ----------
const SILVER = new THREE.Color('#c9ccd1');
const PAGE_W = 0.30, PAGE_D = 0.24;
const SC = 0.12;                                        // suit 1.9 m -> 23 cm over the book
const STAGE_P = new THREE.Vector3(0.015, 0.012, -0.04), STAGE_YAW = THREE.MathUtils.degToRad(-18);
const EARTH_C = new THREE.Vector3(0, -0.40, -0.62), EARTH_S = 0.55 / 8;   // 8 m arc -> 55 cm radius, crest 15 cm above the table, behind the book
const FIX_AT = new THREE.Vector3(-0.072, 0, 0.0), FIX_X = { L_F: -0.0139, L_I: -0.0011, L_X: 0.0139 };
// hardware / suit points in the suit frame (glTF, metres), from the approved GLBs
const HOOK = new THREE.Vector3(-0.12, 1.125, 0.70), REEL = new THREE.Vector3(-0.12, 0.95, 0.175), WRIST = new THREE.Vector3(0.30, 1.12, 0.22);
const CLIP_TO = new THREE.Vector3(0.37, 1.13, 0.47);   // CLIP IT: the bolt floats beside the left glove, held
const NECK = new THREE.Vector3(0, 1.52, 0.0);
const T_TURN = 46000, T_FREE = 62000, T_PROMPT = 45000;
const QS = new URLSearchParams(location.search);
const FAKE = QS.get('fake') === '1';
const FAKE_BRANCH = QS.get('branch') === 'a' ? 'a' : 'b';
const AUTO_IDLE = FAKE ? +(QS.get('auto') || 800) : 10000, CHOICE_WAIT = FAKE ? 1500 : 6000;
const deg = THREE.MathUtils.degToRad;

// ---------- math helpers ----------
const clamp01 = x => Math.min(1, Math.max(0, x));
const k = (t, a, b) => clamp01((t - a) / (b - a));
const easeInOut = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const easeOut = x => 1 - Math.pow(1 - x, 3);
const easeOut2 = x => 1 - (1 - x) * (1 - x);
const bump2 = (t, a, b) => (t <= a || t >= b) ? 0 : Math.pow(Math.sin(Math.PI * (t - a) / (b - a)), 2);

// ---------- pure timeline ----------
// t = script ms; branch = null | 'a' (CLIP IT) | 'b' (LET GO)
export function stateAt(t, branch = null) {
  const S = {};
  // 0:00-0:03 FIX rises 1 cm and stops dead; light sweep across the metal; 0:11 FIX sinks back
  S.fixUp = easeOut(k(t, 200, 1800)) * (1 - easeInOut(k(t, 11000, 12500)));
  S.sweep = k(t, 1500, 4500); S.sweepOn = bump2(t, 1300, 4700);
  S.stars = 0.75 * easeInOut(k(t, 300, 3000));
  // 0:10-0:12 the work site (plate, rail, bolt, wrench) rises out of the page; 0:12-0:18 the suit drifts out, tumbling, until the tether goes taut
  S.hwRise = easeOut(k(t, 9500, 12000));
  S.suitOn = t >= 12000;
  S.drift = easeOut2(k(t, 12000, 18000));
  const s = (t - 18000) / 1000; S.recoil = t > 18000 ? Math.exp(-3.2 * s) * Math.sin(8 * s) : 0;
  S.slack = 1 - k(t, 14000, 18000);
  S.taut = t >= 18000;
  S.breath = Math.sin(2 * Math.PI * t / 4200);
  // 0:16 Earth arc fades in and rolls (rolling runs on real time in apply)
  S.earth = easeInOut(k(t, 16000, 18500));
  // 0:30 silver labels draw on; off before the bolt
  S.labels = easeOut(k(t, 30000, 31500)) * (1 - k(t, 44000, 44800));
  // 0:45 TURN THE BOLT; 0:46-1:02 = 3 turns (the clock holds and follows the reader's turns)
  S.turnPrompt = t >= T_PROMPT && t < T_FREE;
  S.turns = 3 * k(t, T_TURN, T_FREE);
  S.boltAngle = S.turns * 2 * Math.PI;
  S.wrenchAngle = S.turns >= 3 ? 0 : S.boltAngle % (Math.PI / 3);            // ratchet: the handle swings 60 deg, clicks back
  S.boltLift = 0.004 * S.turns;                                               // one 4 mm thread per turn
  S.glow = S.turnPrompt && S.turns < 3 ? 0.5 + 0.5 * Math.sin(t / 180) : 0;   // wrench glows
  S.arc = S.turns / 3; S.arcOn = k(t, T_PROMPT, T_PROMPT + 600) * (1 - k(t, T_FREE + 600, T_FREE + 1400));
  S.choice = t >= T_FREE && !branch;
  // 1:02 branch
  S.free = easeOut(k(t, T_FREE, T_FREE + 800));
  S.clipMove = branch === 'a' ? easeInOut(k(t, 62800, 64600)) : 0;
  S.clipLine = branch === 'a' ? k(t, 63000, 63400) : 0;
  S.spark = branch === 'a' ? bump2(t, 63000, 63700) : 0;
  S.away = branch === 'b' ? (u => u * u * (1.6 - 0.6 * u))(k(t, 62800, 70800)) : 0;   // a slow push, then it just keeps going
  S.trail = branch === 'b' ? k(t, 62900, 63500) * (1 - k(t, 76000, 78000)) : 0;
  // camera (on-screen only, AR keeps the reader's phone): in to the hands for the bolt; out wide to watch the bolt leave
  S.zoom = easeInOut(k(t, 44000, 46000)) * (1 - easeInOut(branch === 'b' ? k(t, 62300, 64300) : k(t, 66000, 68000)));
  S.wide = branch === 'b' ? easeInOut(k(t, 62300, 64300)) * (1 - easeInOut(k(t, 71500, 74000))) : 0;
  // 1:12 SPACEWALK card · 1:15 visor turns to the camera · 1:28 REPAIRS card
  S.fieldnote = t >= 72000 && t < 80000 ? 'spacewalk' : '';
  S.visor = easeInOut(k(t, 75000, 77500));
  S.card = t >= 88000;
  S.place = t >= 42000 && t < 88000 && !S.choice && !(S.turnPrompt && S.turns < 3);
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
const CAM0 = new THREE.Vector3(0.12, 0.40, 0.52), CAM_AT = new THREE.Vector3(0, 0.10, -0.06);
const CAM_WIDE = new THREE.Vector3(0.10, 0.30, 0.62), CAM_WIDE_AT = new THREE.Vector3(-0.13, 0.13, -0.30);
camera.position.copy(CAM0); camera.lookAt(CAM_AT);
const CAM = QS.get('cam');

scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const lights = new THREE.Group(); scene.add(lights);
lights.add(new THREE.HemisphereLight('#eef0f5', '#0a0a0c', 0.6));
const key = new THREE.DirectionalLight('#ffffff', 2.2); key.position.set(-0.5, 0.7, 0.35); lights.add(key);   // sun from the left, like the Earth
const rim = new THREE.DirectionalLight('#dfe6ff', 0.8); rim.position.set(0.4, 0.2, -0.5); lights.add(rim);

const pageTex = new THREE.TextureLoader().load('./assets/ar04/wys_ar04_page_p21_v001.png');
pageTex.colorSpace = THREE.SRGBColorSpace; pageTex.anisotropy = 4;
const page = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W, PAGE_D), new THREE.MeshBasicMaterial({ map: pageTex, toneMapped: false }));
page.rotation.x = -Math.PI / 2;
const worldRoot = new THREE.Group(); worldRoot.add(page); scene.add(worldRoot);
const clipMat = (m) => { m.clippingPlanes = PAGE_CLIP; return m; };
const sprite = (stops, size) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => r.addColorStop(o, col)); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size); return s; };

// faint star field above the page
const stars = (() => { const n = 420, p = new Float32Array(n * 3); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) { const a = rnd() * Math.PI * 2, e = 0.15 + rnd() * 1.2, r = 0.55 + rnd() * 0.3;
    p[3 * i] = r * Math.cos(e) * Math.sin(a); p[3 * i + 1] = 0.06 + r * Math.sin(e) * 0.8; p[3 * i + 2] = -Math.abs(r * Math.cos(e) * Math.cos(a)) * 0.9 - 0.1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ color: '#e2e5ea', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false })); })();
worldRoot.add(stars);

// light sweep across FIX
const sweep = new THREE.PointLight('#ffffff', 0, 0.12, 2); worldRoot.add(sweep);

// ---------- models ----------
const gl = new GLTFLoader();
const parts = {};
const stage = new THREE.Group(); stage.position.copy(STAGE_P); stage.rotation.y = STAGE_YAW; stage.scale.setScalar(SC); worldRoot.add(stage);
const floatG = new THREE.Group(); stage.add(floatG);                 // slow breathing float of the whole work site
const suitRig = new THREE.Group(); floatG.add(suitRig);
const hwRoot = new THREE.Group(); floatG.add(hwRoot);
const fixG = new THREE.Group(); fixG.position.copy(FIX_AT); worldRoot.add(fixG);
let earth = null;
const prepMats = (root) => root.traverse(o => { if (o.isMesh) { o.material = clipMat(o.material.clone()); } });
const pivotAt = (parent, objs, p) => { const g = new THREE.Group(); g.position.copy(p); parent.add(g); for (const o of objs) { if (!o) continue; o.position.sub(p); g.add(o); } return g; };

const modelsLoaded = Promise.all([
  gl.loadAsync('./assets/ar04/wys_ar04_emu_v001.glb'), gl.loadAsync('./assets/ar04/wys_ar04_hardware_v001.glb'),
  gl.loadAsync('./assets/ar04/wys_ar04_earth_arc_v001.glb'), gl.loadAsync('./assets/ar04/wys_ar04_fix_letters_v001.glb'),
  new THREE.TextureLoader().loadAsync('./assets/ar04/T_earth_bluemarble_2048.jpg'),
]).then(([s, h, e, f, etex]) => {
  // suit: helmet + visor turn about the neck at the end
  const suit = s.scene; prepMats(suit); suitRig.add(suit); parts.suit = suit;
  const helmet = suit.getObjectByName('helmet'), visor = suit.getObjectByName('visor');
  parts.head = pivotAt(helmet ? helmet.parent : suit, [helmet, visor], NECK);
  // hardware: bolt and wrench turn about the bolt axis (measured from the bolt's bounds)
  const hw = h.scene; prepMats(hw); hwRoot.add(hw); parts.hw = hw;
  for (const n of ['panel', 'bolt', 'wrench', 'wrench_grip', 'tool_tether', 'handrail', 'tether', 'hook']) parts[n] = hw.getObjectByName(n);
  const bb = new THREE.Box3().setFromObject(parts.bolt), bc = bb.getCenter(new THREE.Vector3());
  parts.boltTop = bb.max.y; parts.boltAxis = new THREE.Vector3(bc.x, bb.max.y, bc.z);
  parts.boltPivot = pivotAt(hw, [parts.bolt], parts.boltAxis.clone());          // pivot AT the head: tumbling must not swing it
  parts.wrenchPivot = pivotAt(hw, [parts.wrench, parts.wrench_grip], new THREE.Vector3(bc.x, 0, bc.z));
  parts.wrench.traverse(o => { if (o.isMesh) { o.material.emissive = SILVER.clone(); o.material.emissiveIntensity = 0; parts.wrenchMat = o.material; } });
  buildBoltFx();
  // Earth arc (shared module: same UVs + sun shader as the approved review page), clipped at the page/table plane
  earth = setupEarth(e.scene, etex, { clippingPlanes: PAGE_CLIP });
  e.scene.position.copy(EARTH_C); e.scene.scale.setScalar(EARTH_S); worldRoot.add(e.scene); earth.setOpacity(0);
  // FIX letters: brushed silver (material from the GLB), lying on the page, top toward -Z
  f.scene.traverse(o => { if (o.name in FIX_X) { o.position.set(FIX_X[o.name], 0, 0); } if (o.isMesh) o.material = clipMat(o.material.clone()); });
  fixG.add(f.scene); parts.fix = f.scene;
  return { suitMeshes: countMeshes(suit), hwParts: hw.children.length, headPivot: !!helmet && !!visor, bolt: parts.boltAxis.toArray().map(v => +v.toFixed(3)) };
});
function countMeshes(o) { let n = 0; o.traverse(x => { if (x.isMesh) n++; }); return n; }

// ---------- tether cable (slack -> taut), bolt progress arc, halo, spark, clip line, trail ----------
const CABLE_N = 24;
const cable = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: CABLE_N }, () => new THREE.Vector3())),
  new THREE.LineBasicMaterial({ color: '#9aa0a8', clippingPlanes: PAGE_CLIP })); floatG.add(cable);
const fx = {};
function buildBoltFx() {
  const A = parts.boltAxis, R = 0.05, y = A.y + 0.012;
  class Circ extends THREE.Curve { getPoint(u, out = new THREE.Vector3()) { const a = -u * Math.PI * 2 + Math.PI / 2; return out.set(A.x + R * Math.cos(a), y, A.z - R * Math.sin(a)); } }
  fx.arcGeo = new THREE.TubeGeometry(new Circ(), 96, 0.0042, 4, true);
  // white progress on a dark track: the plate is light grey, so the ring needs its own dark ground to read (>= 3:1)
  fx.arc = new THREE.Mesh(fx.arcGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, transparent: true }));
  fx.track = new THREE.Mesh(new THREE.TubeGeometry(new Circ(), 96, 0.0075, 6, true), new THREE.MeshBasicMaterial({ color: '#15171b', toneMapped: false, transparent: true }));
  fx.arc.renderOrder = 3;
  fx.halo = sprite([[0, 'rgba(255,255,255,0.95)'], [0.25, 'rgba(220,226,235,0.45)'], [1, 'rgba(200,205,215,0)']], 0.09);
  fx.spark = sprite([[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,236,190,0.8)'], [1, 'rgba(255,200,120,0)']], 0.22);
  fx.clipLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#ee8c1f', transparent: true }));
  fx.trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#e6e8ec', transparent: true }));
  for (const o of [fx.arc, fx.track, fx.halo, fx.spark, fx.clipLine, fx.trail]) hwRoot.add(o);
  fx.start = new THREE.Vector3(A.x, A.y + 0.04, A.z);
  // LET GO: the bolt heads off to the reader's left, over the Earth's limb in open sky (never behind the suit), far behind the book
  stage.updateMatrix(); fx.end = new THREE.Vector3(-0.36, 0.27, -0.64).applyMatrix4(stage.matrix.clone().invert());
}

// ---------- apply state -> scene ----------
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Vector3();
const TETHER_DIR = new THREE.Vector3(0, 0.32, 0.95).normalize();
function apply(S, t, rt) {
  // FIX + sweep + stars
  fixG.position.y = -0.0025 + 0.0125 * S.fixUp; fixG.rotation.x = deg(32) * S.fixUp; fixG.visible = S.fixUp > 0.001 || t < 200;
  sweep.position.set(-0.06 + 0.12 * S.sweep, 0.02, FIX_AT.z + 0.012); sweep.intensity = 0.05 * S.sweepOn;
  stars.material.opacity = S.stars;
  if (!parts.hw) return;
  // work site rises; suit drifts out tumbling, stops dead on the tether, small recoil; whole site breathes
  hwRoot.position.y = -1.9 * (1 - S.hwRise); hwRoot.visible = S.hwRise > 0.001;
  const u = S.drift, w = 1 - u;
  suitRig.visible = S.suitOn;
  suitRig.position.set(0.35 * w, -2.7 * w, -0.5 * w).addScaledVector(TETHER_DIR, 0.05 * S.recoil);
  suitRig.rotation.set(deg(30) * w + deg(1.5) * S.recoil, deg(80) * w, deg(-35) * w);
  floatG.position.y = 0.02 * S.breath; floatG.rotation.x = deg(0.5) * S.breath;
  parts.tether.visible = S.taut; parts.tool_tether.visible = t >= 18500;
  cable.visible = S.suitOn && !S.taut;
  if (cable.visible) { suitRig.updateMatrix(); hwRoot.updateMatrix();
    _a.copy(REEL).applyMatrix4(suitRig.matrix); _b.copy(HOOK).applyMatrix4(hwRoot.matrix); _m.addVectors(_a, _b).multiplyScalar(0.5); _m.y -= 0.45 * S.slack;
    const p = cable.geometry.attributes.position;
    for (let i = 0; i < CABLE_N; i++) { const s = i / (CABLE_N - 1), q = 1 - s; p.setXYZ(i, q * q * _a.x + 2 * q * s * _m.x + s * s * _b.x, q * q * _a.y + 2 * q * s * _m.y + s * s * _b.y, q * q * _a.z + 2 * q * s * _m.z + s * s * _b.z); }
    p.needsUpdate = true; cable.geometry.computeBoundingSphere(); }
  // Earth
  if (earth) { earth.setOpacity(S.earth); earth.roll(rt); }
  // bolt + ratchet
  const bp = parts.boltPivot, A = parts.boltAxis;
  bp.rotation.set(0, S.boltAngle, 0); bp.position.set(A.x, A.y + S.boltLift + 0.04 * S.free, A.z); bp.scale.setScalar(1);
  parts.wrenchPivot.rotation.y = S.wrenchAngle; parts.wrenchMat.emissiveIntensity = 0.6 * S.glow;
  fx.halo.visible = S.away > 0 || S.free > 0; fx.halo.material.opacity = S.away > 0 ? 1 : 0.5 * S.free * (1 - S.clipMove * 0.6);   // halo only once the bolt is free
  if (S.clipMove > 0) {                           // CLIP IT: floats to the glove on a tiny tether
    _c.lerpVectors(fx.start, CLIP_TO, S.clipMove); _c.y += 0.01 * Math.sin(t / 600) * S.clipMove;
    bp.position.copy(_c); bp.rotation.set(deg(20) * S.clipMove, S.boltAngle + t / 900, 0);
  } else if (S.away > 0) {                        // LET GO: drifts away turning, getting smaller, never stops
    _c.lerpVectors(fx.start, fx.end, S.away); _c.x -= 0.9 * Math.sin(S.away * Math.PI); _c.y += 0.5 * Math.sin(S.away * Math.PI);
    bp.position.copy(_c); bp.rotation.set(t / 700, S.boltAngle + t / 1100, t / 1500); bp.scale.setScalar(1 - 0.55 * S.away);
  }
  _c.copy(bp.position);                                            // bolt head in the work-site frame
  fx.halo.position.copy(_c); fx.halo.scale.setScalar(S.away > 0 ? 0.42 * (1 - 0.7 * S.away) : 0.12);   // a glint big enough to follow, shrinking to a speck
  fx.arc.visible = fx.track.visible = S.arcOn > 0.01; fx.arc.material.opacity = S.arcOn; fx.track.material.opacity = 0.85 * S.arcOn;
  fx.arcGeo.setDrawRange(0, Math.floor(S.arc * 96) * 4 * 6);
  fx.spark.visible = S.spark > 0.01; fx.spark.position.copy(_c); fx.spark.material.opacity = S.spark; fx.spark.scale.setScalar(0.08 + 0.2 * S.spark);
  fx.clipLine.visible = S.clipLine > 0; fx.clipLine.material.opacity = S.clipLine;
  if (fx.clipLine.visible) { const p = fx.clipLine.geometry.attributes.position; p.setXYZ(0, _c.x, _c.y, _c.z); p.setXYZ(1, WRIST.x, WRIST.y, WRIST.z); p.needsUpdate = true; fx.clipLine.geometry.computeBoundingSphere(); }
  fx.trail.visible = S.trail > 0; fx.trail.material.opacity = 0.55 * S.trail;
  if (fx.trail.visible) { const p = fx.trail.geometry.attributes.position; p.setXYZ(0, fx.start.x, fx.start.y, fx.start.z); p.setXYZ(1, _c.x, _c.y, _c.z); p.needsUpdate = true; fx.trail.geometry.computeBoundingSphere(); }
  fx.boltNow = _c.clone();
  // visor turns to the camera (helmet pivots back and toward the reader)
  parts.head.rotation.set(-deg(24) * S.visor, deg(12) * S.visor, 0);
}

// ---------- labels (HTML + SVG hairlines) ----------
const LABS = [
  { id: 'emu', text: 'EMU · SPACESUIT', p: new THREE.Vector3(0.14, 1.74, 0.02), dx: 70, dy: -50, in: 'suit' },
  { id: 'hours', text: '5–7 h OUTSIDE', p: new THREE.Vector3(-0.22, 1.45, -0.33), dx: -170, dy: -40, in: 'suit' },
  { id: 'tether', text: 'SAFETY TETHER', p: new THREE.Vector3(-0.12, 1.07, 0.42), dx: -175, dy: 40, in: 'hw' },
  { id: 'rail', text: 'HANDRAIL', p: new THREE.Vector3(-0.32, 1.115, 0.70), dx: -120, dy: 80, in: 'hw' },
];
const svg = document.getElementById('hair');
for (const L of LABS) {
  L.d = document.createElement('div'); L.d.className = 'lab'; L.d.textContent = L.text; document.getElementById('labels').appendChild(L.d);
  L.line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); L.dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); L.dot.setAttribute('r', 2.5);
  svg.appendChild(L.line); svg.appendChild(L.dot); L.state = {};
}
const _v = new THREE.Vector3();
function updateLabels(S, hidden) {
  const cam = r3.camera, rect = r3.renderer.domElement.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
  for (const L of LABS) {
    const on = !hidden && S.labels > 0.01 && parts.hw;
    if (on) { _v.copy(L.p); (L.in === 'suit' ? suitRig : hwRoot).localToWorld(_v); _v.project(cam); }
    const ok = on && _v.z < 1;
    const ax = rect.left + (_v.x + 1) / 2 * rect.width, ay = rect.top + (1 - _v.y) / 2 * rect.height;
    const bw = L.d.offsetWidth, bh = L.d.offsetHeight;
    let x = ax + L.dx - (L.dx < 0 ? bw : 0), y = ay + L.dy - bh / 2;
    x = Math.min(W - 4 - bw, Math.max(4, x)); y = Math.min(H - 70 - bh, Math.max(54, y));
    const lx = L.dx < 0 ? x + bw : x, ly = y + bh / 2, e = S.labels;           // hairline draws from the part to the label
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
  renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); pull = Math.max(1, 0.85 / camera.aspect) ** 1.05;   // portrait: pull back
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();
const _cp = new THREE.Vector3(), _ct = new THREE.Vector3(), _bw = new THREE.Vector3();
function placeCamera(S) {
  if (state.ar) return;
  if (CAM === 'top') { camera.position.set(0, 0.7, 0.02); camera.lookAt(0, 0, -0.02); return; }
  _cp.copy(CAM0).sub(CAM_AT).multiplyScalar(pull).add(CAM_AT); _ct.copy(CAM_AT);
  if (S.zoom > 0 && fx.boltNow) { hwRoot.localToWorld(_bw.copy(parts.boltAxis)); _cp.lerp(_a.copy(_bw).add(new THREE.Vector3(0.07, 0.10, 0.15).multiplyScalar(pull)), S.zoom); _ct.lerp(_bw, S.zoom); }
  if (S.wide > 0) { _cp.lerp(_a.copy(CAM_WIDE).sub(CAM_WIDE_AT).multiplyScalar(pull).add(CAM_WIDE_AT), S.wide); _ct.lerp(CAM_WIDE_AT, S.wide); }
  camera.position.copy(_cp); camera.lookAt(_ct);
}
const _n = new THREE.Vector3(), _p = new THREE.Vector3();
function updateClip() { worldRoot.updateMatrixWorld(true); _n.set(0, 1, 0).transformDirection(worldRoot.matrixWorld); worldRoot.getWorldPosition(_p); PAGE_CLIP[0].setFromNormalAndCoplanarPoint(_n, _p); }

// ---------- experience ----------
const $ = (id) => document.getElementById(id);
const AR_WANTED = !FAKE && QS.get('ar') !== '0';
const FN = { spacewalk: ['FIELD NOTES · SPACEWALK', '5–7 h', 'Spacewalks generally last five to seven hours, often about six and a half. Every tool is tethered. A dropped bolt does not fall; it just leaves.'] };
const NOTES = [{ a: 300, b: 5000, text: '10:30 GMT · ORBIT 04', mono: true }, { a: 5400, b: 10400, text: 'Something is always broken.' }];
const state = { phase: 'loading', ar: false, tracking: false, t: 0, lastR: 0, turns: 0, holdR: null, lastInput: 0, branch: null, choiceR: null,
  played: new Set(), sfx: new Set(), drag: null, startRt: 0, ratchetStep: 0 };
const audio = FAKE ? null : createAudio('./assets/ar04/audio/');
let r3 = { renderer, scene, camera };
const textAt = (list, t) => { for (const c of list) if (t >= c.a && t < c.b) return c; return null; };
function setText(id, txt) { const el = $(id); if (!el) return; if (txt && el.textContent !== txt) el.textContent = txt; el.classList.toggle('on', !!txt); }
function status(msg) { setText('status', msg || ''); }
function rawMs() { if (FAKE) return window.__ar04.fakeT || 0; return audio.started ? audio.now() : 0; }
const capsFor = (b) => VO.filter(v => !v.branch || v.branch === b).map(v => ({ a: v.cue * 1000, b: (v.cue + v.dur + 0.4) * 1000, text: v.text }));

// the holding script clock
function advance(r) {
  const dt = Math.min(1000, Math.max(0, r - state.lastR)); state.lastR = r;
  if (state.phase !== 'running') return;
  let t = state.t;
  if (t < T_TURN) { t = Math.min(T_TURN, t + dt); if (t >= T_TURN) { state.holdR = r; state.lastInput = r; } }
  else if (state.turns < 3) {
    if (r - state.lastInput >= AUTO_IDLE) state.turns = Math.min(3, state.turns + dt * 3 / (T_FREE - T_TURN));   // turns itself after 10 s idle
    t = T_TURN + (T_FREE - T_TURN) * state.turns / 3;
    if (state.turns >= 3) { t = T_FREE; state.choiceR = r; }
  } else if (!state.branch) {
    t = T_FREE; if (state.choiceR === null) state.choiceR = r;
    if (r - state.choiceR >= CHOICE_WAIT) choose(FAKE ? FAKE_BRANCH : 'b');
  } else t += dt;
  // ratchet click every 60 deg
  const step = Math.floor(state.turns * 6); if (step > state.ratchetStep) { state.ratchetStep = step; if (audio) audio.cue('ratchet', 0); }
  state.t = t;
}
function choose(b) {
  if (state.branch || state.turns < 3) return;
  state.branch = b; $('choice-wrap').hidden = true; if (audio) { audio.ui(); if (b === 'a') audio.cue('clip', 1000); }
}
function beginTimeline() { if (state.phase === 'running') return; if (audio) audio.start(); state.phase = 'running';
  Object.assign(state, { t: 0, lastR: rawMs(), turns: 0, holdR: null, branch: null, choiceR: null, ratchetStep: 0 }); state.played.clear(); state.sfx.clear(); }

// TURN THE BOLT: drag round the bolt's screen position; any direction counts, one full circle = one turn
function boltScreen() { if (!fx.boltNow) return null; _v.copy(fx.boltNow); hwRoot.localToWorld(_v); _v.project(r3.camera);
  const rect = r3.renderer.domElement.getBoundingClientRect(); return { x: rect.left + (_v.x + 1) / 2 * rect.width, y: rect.top + (1 - _v.y) / 2 * rect.height }; }
const turning = () => state.phase === 'running' && state.t >= T_TURN && state.turns < 3 && (!state.ar || state.tracking);
function onDrag(e) {
  if (!turning()) { state.drag = null; return; }
  const c = boltScreen(); if (!c) return; const a = Math.atan2(e.clientY - c.y, e.clientX - c.x);
  if (state.drag !== null) { let d = a - state.drag; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < 1.2) { state.turns = Math.min(3, state.turns + Math.abs(d) / (2 * Math.PI)); state.lastInput = rawMs(); } }
  state.drag = a;
}
window.addEventListener('pointerdown', (e) => { state.drag = null; onDrag(e); });
window.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') onDrag(e); });
window.addEventListener('pointerup', () => { state.drag = null; });

function tick() {
  const r = rawMs(); advance(r); const t = state.t;
  const S = stateAt(t, state.branch);
  if (state.phase === 'running') {
    for (const v of VO) if (!state.played.has(v.id) && (!v.branch || v.branch === state.branch) && t >= v.cue * 1000) { state.played.add(v.id); if (audio && t < v.cue * 1000 + 1500) audio.cue(v.id, 0); }
    const once = (id, at, fn) => { if (!state.sfx.has(id) && t >= at) { state.sfx.add(id); if (audio && t < at + 1500) fn(); } };
    once('clink', 2000, () => audio.cue('clink', 0)); once('out', 12000, () => audio.goOutside()); once('taut', 18000, () => audio.cue('taut', 0));
    once('room', 40000, () => {}); if (t >= 40000) preloadRoom();
    setText('caption', (textAt(capsFor(state.branch), t) || {}).text || '');
    const n = textAt(NOTES, t); setText('note', n ? n.text : ''); $('note').classList.toggle('mono', !!(n && n.mono));
    $('turn').classList.toggle('on', S.turnPrompt && state.turns < 3);
    const sub = `DRAG IN A CIRCLE ROUND THE BOLT · ${Math.min(3, Math.floor(state.turns + 1e-6))} / 3`; if ($('turn-sub').textContent !== sub) $('turn-sub').textContent = sub;
    $('choice-wrap').hidden = !S.choice;
    $('place-wrap').hidden = !S.place || state.roomOpen;
    $('card').hidden = !S.card;
  }
  const fn = FN[S.fieldnote]; if (fn) { setText('fn-tag', fn[0]); setText('fn-fig', fn[1]); setText('fn-body', fn[2]); } $('fieldnote').classList.toggle('on', !!fn);
  const rt = FAKE ? r : performance.now() - state.startRt;
  apply(S, t, rt); placeCamera(S); updateClip(); r3.renderer.render(r3.scene, r3.camera);
  updateLabels(S, state.ar && !state.tracking);
  Object.assign(window.__ar04, { last: S, t, raw: r });
}
function loop() { tick(); requestAnimationFrame(loop); }

async function startAR() {
  const { MindARThree } = await import('mindar-image-three');
  const mindar = new MindARThree({ container: $('ar'), imageTargetSrc: './assets/ar04/wys_ar04_target_p29_11x9in_v001.mind',
    uiLoading: 'no', uiScanning: 'no', uiError: 'no', filterMinCF: 0.0001, filterBeta: 0.001 });
  const R = mindar.renderer;
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.localClippingEnabled = true;
  mindar.scene.add(lights);
  const anchor = mindar.addAnchor(0);
  worldRoot.rotation.set(Math.PI / 2, 0, 0); worldRoot.scale.setScalar(1 / PAGE_W); page.visible = false;
  anchor.group.add(worldRoot);
  anchor.onTargetFound = () => { state.tracking = true; status(''); if (state.phase !== 'running') beginTimeline(); };
  anchor.onTargetLost = () => { state.tracking = false; status('Point the camera at page 29'); };
  status('Point the camera at page 29');
  await mindar.start(); arCam = mindar;
  renderer.domElement.style.display = 'none';
  mindar.scene.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture;
  r3 = { renderer: R, scene: mindar.scene, camera: mindar.camera }; state.ar = true;
}
async function onStart() {
  $('start').hidden = true; await audio.unlock(); audio.ui();
  if (AR_WANTED) {
    try { await startAR(); return; }
    catch (e) { console.warn('AR unavailable, playing on screen', e); state.arError = String(e); status('No camera available, so the spacewalk plays on screen.'); setTimeout(() => status(''), 4000); }
  }
  beginTimeline();
}
// PLACE IN ROOM / MAKE IT BIG: the suit at 1:1 (about 1.9 m) on the floor, the Earth arc behind it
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
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/ar04/wys_ar04_room_v001.glb');
  if (!IS_IOS && !mv.loaded) await new Promise(r => mv.addEventListener('load', r, { once: true }));
  if (mv.canActivateAR) { $('room-hint').textContent = 'Point at the floor. The suit is 1:1, about 1.9 m tall.'; await new Promise(r => setTimeout(r, 300)); mv.activateAR(); }
  else $('room-hint').textContent = 'MAKE IT BIG · drag to walk round the suit. AR room placement needs a phone with AR.';
}
function closeRoom() { $('room').hidden = true; state.roomOpen = false; resumeCamera(); if (skipped) { skipped = false; $('start').hidden = false; } }
function restart() {
  if (audio) audio.stop();
  $('card').hidden = true; $('choice-wrap').hidden = true; state.phase = 'idle'; closeRoom();
  if (!state.ar || state.tracking) beginTimeline(); else status('Point the camera at page 29');
}

window.__ar04 = { ready: false, fake: FAKE, state, stateAt, fakeT: 0, last: null, t: 0, programs: () => renderer.info.programs.length,
  tris: () => renderer.info.render.triangles, calls: () => renderer.info.render.calls, start: () => onStart(), tick: () => tick(), parts: () => parts,
  labels: () => LABS.map(L => ({ id: L.id, ...L.state })), boltScreen, choose, missingAudio: () => audio ? audio.missing : null };
$('start-btn').addEventListener('click', onStart);
$('clip').addEventListener('click', () => choose('a')); $('letgo').addEventListener('click', () => choose('b'));
$('place').addEventListener('click', placeInRoom); $('place2').addEventListener('click', placeInRoom); $('room-close').addEventListener('click', closeRoom);
$('restart').addEventListener('click', restart);
$('exit').addEventListener('click', () => { if (audio) audio.stop(); $('card').hidden = true; state.phase = 'idle'; status('Back to the page. Orbit 05 is at 12:00.'); });

Promise.all([modelsLoaded, audio ? audio.loaded : null]).then(([mi]) => {
  renderer.compile(scene, camera);
  for (const [t, b] of [[2000, null], [15000, null], [20000, null], [50000, null], [64000, 'a'], [66000, 'b'], [80000, 'b']]) { apply(stateAt(t, b), t, t); updateClip(); renderer.render(scene, camera); }
  apply(stateAt(0), 0, 0);
  window.__ar04.info = { ...mi, programsAfterPrewarm: renderer.info.programs.length };
  window.__ar04.ready = true; state.startRt = performance.now();
  if (FAKE) { $('start').hidden = true; beginTimeline(); }
  else { state.phase = 'idle'; $('start-btn').disabled = false; $('start-btn').textContent = 'TAP TO START'; }
  if (!FAKE) requestAnimationFrame(loop); else tick();
}).catch((e) => { window.__ar04 && (window.__ar04.error = String(e)); console.error(e); const b = $('start-btn'); if (b) b.textContent = 'Could not load: ' + e.message; });

// ---------- SKIP TO 3D MODEL: skip the lesson -> the 3D model -> PLACE IN ROOM -> photo with the phone's own AR camera ----------
let skipped = false;
async function skipTo3D() {
  skipped = true; $('start').hidden = true;
  const mv = $('room-mv'); $('room').hidden = false; state.roomOpen = true;
  $('room-place').hidden = true; $('room-hint').textContent = 'Loading the 3D model…';
  await preloadRoom();
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/ar04/wys_ar04_room_v001.glb');
  try { await mv.updateComplete; } catch (e) {}
  const canAR = !!mv.canActivateAR;
  $('room-place').hidden = !canAR;
  $('room-hint').textContent = !canAR ? 'Drag to turn it. Room placement needs a phone with AR.'
    : IS_IOS ? 'Drag to turn it. Tap PLACE IN ROOM, then the white shutter button takes a photo with it.'
    : 'Drag to turn it. Tap PLACE IN ROOM, then take a screenshot for a photo with it.';
}
$('skip-btn').addEventListener('click', skipTo3D);
$('room-place').addEventListener('click', () => { pauseCamera(); $('room-mv').activateAR(); });
