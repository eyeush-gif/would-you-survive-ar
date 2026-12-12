// AR1 FLOAT · "Wake up in the pod" · viewer without tracking/audio/UI (prototype step 1)
// Scene units: metres. The printed page p.9 lies flat on y = 0 (300 x 240 mm).
// The pod is built in code at 1:1 and shown at page scale (POD_SCALE), with the page as its wall.
// Every beat is a pure function of time (ms) -> pose. Weightless rules at 50 % (see
// 04_ASSET_PLANNING/Asset_Production_Plan_v1.md §9): no gravity bounces, slow-in, damped
// overshoot, overlapping joints, two-axis drift.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createAudio, VO } from './ar01_audio.js';

// ---------- constants ----------
const ICE = new THREE.Color('#8ecbef');          // page stock ice blue (sampled from p.9)
const ICE_LIGHT = new THREE.Color('#d9f1ff');
const PAGE_W = 0.30, PAGE_D = 0.24;
const POD_SCALE = 0.1;                           // 2.0 m pod -> 20 cm on the page
const POD = { w: 0.9, h: 2.0, depth: 0.34 };
const BAG = { rx: 0.29, rz: 0.22, knee: 0.17, kneeY: 0.62, kneeW: 0.32, zc: 0.24, y0: 0.12, y1: 1.36, segH: 28, segA: 14 };
// bag cross-section follows the body: deeper at the bent knees, flatter at the chest and feet
const bagTaper = y => 1 - 0.18 * Math.pow(1 - (y - BAG.y0) / (BAG.y1 - BAG.y0), 2);
const bagDepth = y => BAG.rz + BAG.knee * Math.exp(-Math.pow((y - BAG.kneeY) / BAG.kneeW, 2));
const HUMAN_H = 1.75;
const QS = new URLSearchParams(location.search);
// mode=preview: the 20 s compressed timeline (tests, motion renders). Default: the 75 s script timeline with audio.
const MODE = QS.get('mode') === 'preview' ? 'preview' : 'exp';
const T = MODE === 'preview'
  ? { glowA: 200, glowB: 700, riseA: 600, riseB: 3000, riseSettle: 4000, armsA: 5000, armsB: 11000, armsSettle: 12000, zipA: 12600 }
  : { glowA: 200, glowB: 2000, riseA: 12000, riseB: 14400, riseSettle: 15400, armsA: 18000, armsB: 24000, armsSettle: 25000, zipA: 42000 };
// zip-relative beats keep the approved motion: unzip 2.2 s, drift out 5.2 s starting 1.7 s after the zip starts
const zipBeats = (z) => ({ zipA: z, zipB: z + 2200, driftA: z + 1700, driftB: z + 6900 });

// ---------- math helpers (pure) ----------
const clamp01 = x => Math.min(1, Math.max(0, x));
const k = (t, a, b) => clamp01((t - a) / (b - a));
const easeInOut = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const easeOut = x => 1 - Math.pow(1 - x, 3);
const bump2 = (t, a, b) => (t <= a || t >= b) ? 0 : Math.pow(Math.sin(Math.PI * (t - a) / (b - a)), 2);   // zero speed at both ends
// slow-in, overshoot by `over`, damped weightless return (no bounce floor)
function overshoot(t, a, b, settle, over = 0.05) {
  if (t <= a) return 0;
  if (t < b) return (1 + over) * easeInOut(k(t, a, b));
  const u = (t - b) / (settle - b), damp = 3.2, w = Math.PI * 1.15;
  // damped return with zero starting velocity (no kick at the hand-over)
  return 1 + over * Math.exp(-damp * u) * (Math.cos(w * u) + (damp / w) * Math.sin(w * u));
}

// ---------- pure timelines ----------
export function poseAt(t, zipAt = T.zipA, rulerAt = 1e12) {
  const Z = zipBeats(zipAt);
  const glow = 0.30 + 0.32 * bump2(t, T.glowA, T.glowB + 700) + 0.12 * easeInOut(k(t, T.riseA, T.riseB));
  const rise = overshoot(t, T.riseA, T.riseB, T.riseSettle, 0.05);
  const riseTilt = bump2(t, T.riseA, T.riseSettle);
  // arms: shoulder leads, elbow +120 ms, wrist +250 ms (overlapping action)
  const arm = {
    shoulder: overshoot(t, T.armsA, T.armsB, T.armsSettle, 0.05),
    elbow: overshoot(t, T.armsA + 120, T.armsB + 120, T.armsSettle + 120, 0.06),
    wrist: overshoot(t, T.armsA + 250, T.armsB + 250, T.armsSettle + 250, 0.08),
  };
  // zip pull: tiny anticipation up (150 ms), then down the bag
  let zip = 0;
  zip = -0.04 * bump2(t, Z.zipA, Z.zipA + 300) + easeInOut(k(t, Z.zipA + 200, Z.zipB - 400));
  // flaps follow the zip with lag, overshoot 6 %, slow damped settle
  const flap = overshoot(t, Z.zipA + 400, Z.zipB, Z.zipB + 900, 0.06);
  // drift out: arc forward, slight rise and return, two-axis roll; never fully still
  const d = easeInOut(k(t, Z.driftA, Z.driftB));
  const drift = {
    z: 0.42 * d, y: 0.10 * Math.sin(Math.PI * d) + 0.04 * d,
    roll: THREE.MathUtils.degToRad(7) * Math.sin(Math.PI * 0.9 * d),
    pitch: THREE.MathUtils.degToRad(-5) * Math.sin(Math.PI * d) + THREE.MathUtils.degToRad(-3) * d,
    yaw: THREE.MathUtils.degToRad(9) * easeOut(d),
    lag: easeInOut(k(t, Z.driftA, Z.driftA + 900)) * Math.exp(-3 * k(t, Z.driftA + 800, Z.driftB)) * Math.sin(Math.PI * 2 * 0.45 * Math.max(0, t - Z.driftA) / 1000),
  };
  const breathe = Math.sin(2 * Math.PI * t / 4200);
  const idle = { a: Math.sin(2 * Math.PI * t / 9000), b: Math.sin(2 * Math.PI * t / 13000 + 1.3) };
  // script beats that exist only on the 75 s timeline
  const exp = MODE === 'exp' ? 1 : 0;
  // FLOAT letters (0:03-0:12): one by one they lift 2 cm and tilt up, weightless; slide aside and fade as the pod rises (0:12-0:15.5)
  const aside = easeInOut(k(t, 12000, 15500));
  const floatL = [0, 1, 2, 3, 4].map(i => { const a = 3000 + i * 220;
    return { u: easeInOut(k(t, a, a + 2600)), aside, op: exp * clamp01((t - a) / 700) * (1 - aside) }; });
  // hairline labels (0:18-0:26 draw on one by one; fade before TAP TO UNZIP at 0:40)
  const labels = [0, 1, 2, 3].map(i => { const a = 18500 + i * 1600, out = 1 - k(t, 39200, 40000);
    return { line: exp * easeOut(k(t, a, a + 600)) * out, text: exp * k(t, a + 400, a + 900) * out }; });
  // +5 cm ruler draws on (0.8 s), Earth ghost fades in after it
  // (the ruler and the Earth body stand in his way out at 1:00, so they fade 0:59.2-1:00.4)
  const rOut = 1 - k(t, 59200, 60400);
  const ruler = { bar: exp * easeInOut(k(t, rulerAt, rulerAt + 800)) * rOut, ghost: exp * easeInOut(k(t, rulerAt + 300, rulerAt + 1500)) * rOut, label: exp * k(t, rulerAt + 800, rulerAt + 1300) * rOut };
  // 1:00 the astronaut drifts out of frame to the right ("to work"): slow start, 6 s, slight rise and turn; gone after 1:06
  const exit = exp * easeInOut(k(t, 60000, 66000));
  // LED strip: blue -> white morning light at 1:00 (3 s)
  const led = exp * easeInOut(k(t, 60000, 63000));
  return { t, glow, rise, riseTilt, arm, zip, flap, drift, breathe, idle, floatL, labels, ruler, led, exit };
}

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.localClippingEnabled = true;
const PAGE_CLIP = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];   // keep y >= 0
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#000000');
const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 10);
camera.position.set(0.0, 0.46, 0.24);
camera.lookAt(0, 0.02, -0.005);
const CAM0 = camera.position.clone(), CAM_AT = new THREE.Vector3(0, 0.02, -0.005);
const CAM = QS.get('cam');
if (CAM === 'side') { camera.position.set(0.42, 0.06, 0.0); camera.lookAt(0, 0.05, 0); }
if (CAM === 'top') { camera.position.set(0, 0.5, 0.0001); camera.lookAt(0, 0, 0); }

const lights = new THREE.Group(); scene.add(lights);           // moved into MindAR's scene in AR mode
const HEMI_NIGHT = new THREE.Color('#cfe9ff'), HEMI_MORNING = new THREE.Color('#fff4e6');
const hemi = new THREE.HemisphereLight('#cfe9ff', '#06080c', 0.55); lights.add(hemi);
const key = new THREE.DirectionalLight('#ffffff', 1.6); key.position.set(0.25, 0.6, 0.45); lights.add(key);
const rim = new THREE.DirectionalLight(ICE, 1.4); rim.position.set(-0.4, 0.25, -0.5); lights.add(rim);

// page (the printed p.9)
const tex = new THREE.TextureLoader().load('./assets/wys_ar01_page_p09_v001.png');
tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
const page = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W, PAGE_D), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
page.rotation.x = -Math.PI / 2;
const worldRoot = new THREE.Group(); worldRoot.add(page); scene.add(worldRoot);

// glow (chapter colour light rising off the page)
const glowCanvas = document.createElement('canvas'); glowCanvas.width = glowCanvas.height = 128;
{ const g = glowCanvas.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(142,203,239,0.7)'); r.addColorStop(1, 'rgba(142,203,239,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }
const glowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glowCanvas), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), glowMat);
glow.rotation.x = -Math.PI / 2; glow.position.y = 0.002; worldRoot.add(glow);

// ---------- pod (built in code, pod-local: Y up, front +Z, wall at z = 0) ----------
const matPanel = new THREE.MeshStandardMaterial({ color: '#c9d3da', roughness: 0.75, metalness: 0.05 });
const matDark = new THREE.MeshStandardMaterial({ color: '#2b3440', roughness: 0.6, metalness: 0.2 });
const matLED = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: ICE_LIGHT, emissiveIntensity: 2.2 });
const ledMats = [matLED];
const LED_BLUE = new THREE.Color('#3f97d6');       // night blue (reads as blue even at emissive 2.2)                          // LED strip: blue -> white at 1:00 (Forma 'led' added on load)
const WHITE = new THREE.Color('#ffffff');
const matBag = new THREE.MeshStandardMaterial({ color: '#7f97ab', roughness: 0.9, side: THREE.DoubleSide });
const matPhotoA = new THREE.MeshStandardMaterial({ color: '#e8d9b8', roughness: 0.8 });
const matPhotoB = new THREE.MeshStandardMaterial({ color: '#b9d4c4', roughness: 0.8 });
const matLine = new THREE.LineBasicMaterial({ color: ICE, transparent: true, opacity: 0.55 });
const matWire = new THREE.LineBasicMaterial({ color: ICE, transparent: true, opacity: 0.08 });

const podRoot = new THREE.Group();                // page-anchored root
podRoot.scale.setScalar(POD_SCALE);
podRoot.position.set(0.0, 0, 0.004);
worldRoot.add(podRoot);
const podTilt = new THREE.Group(); podRoot.add(podTilt);
const pod = new THREE.Group();                    // upright pod; rotated so the page is its wall
pod.rotation.x = -Math.PI / 2;                    // pod +Y -> page top (-Z), pod front +Z -> up (+Y)
pod.position.z = POD.h / 2;                       // centre the pod on the page
podTilt.add(pod);

function addBox(w, h, d, x, y, z, mat, lines = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); pod.add(m);
  if (lines) { const l = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), matLine); m.add(l); }
  return m;
}
// shell: default = the Forma-built GLB (05_3D_ASSETS/AR01_FLOAT/export, pod-local frame, metres);
// ?pod=code = the original code-built boxes
const POD_SRC = new URLSearchParams(location.search).get('pod') === 'code' ? 'code' : 'forma';   // default: Forma pod, approved 2026-12-06
let podShellLoaded = Promise.resolve(null);
if (POD_SRC === 'forma') {
  const prep = (g) => { g.scene.traverse(o => { if (!o.isMesh) return;
    o.material.clippingPlanes = PAGE_CLIP;                                       // same page cut-off as the code materials
    if (o.material.name === 'led') { o.material.emissiveIntensity = 2.2; ledMats.push(o.material); }
    if (o.material.name === 'display') o.material.emissiveIntensity = 1.4; }); return g.scene; };
  const gl = new GLTFLoader();
  podShellLoaded = Promise.all([gl.loadAsync('./assets/wys_ar01_pod_forma_v002.glb'), gl.loadAsync('./assets/wys_ar01_props_forma_v002.glb')]).then(([gPod, gProps]) => {
    const shell = prep(gPod), props = prep(gProps);
    const zp = props.getObjectByName('zip_pull'); zipPull.add(zp);              // modelled at the origin; applyFlaps moves the anchor
    pod.add(shell, props);
    return { podShell: 'forma', podParts: shell.children.length, propParts: props.children.length + 1 };
  });
} else {
  addBox(POD.w, POD.h, 0.04, 0, POD.h / 2, 0.02, matPanel);                       // back wall
  addBox(0.04, POD.h, POD.depth, -POD.w / 2, POD.h / 2, POD.depth / 2, matPanel);  // side walls
  addBox(0.04, POD.h, POD.depth, POD.w / 2, POD.h / 2, POD.depth / 2, matPanel);
  addBox(POD.w, 0.04, POD.depth, 0, POD.h, POD.depth / 2, matPanel);               // ceiling
  addBox(POD.w, 0.04, POD.depth, 0, 0, POD.depth / 2, matPanel);                   // floor
  addBox(POD.w - 0.12, 0.025, 0.02, 0, POD.h - 0.05, POD.depth - 0.02, matLED, false); // LED strip
  const vent = addBox(0.32, 0.12, 0.05, 0, 1.78, 0.065, matDark);                  // air vent at head height
  for (let i = 0; i < 5; i++) addBox(0.29, 0.008, 0.02, 0, 1.74 + i * 0.02, 0.095, matPanel, false);
}
if (POD_SRC === 'code') {
  // laptop on an arm (right of the sleeper, viewer's left)
  addBox(0.03, 0.03, 0.22, -0.33, 1.32, 0.13, matDark, false);
  const lapBase = addBox(0.24, 0.015, 0.17, -0.33, 1.25, 0.26, matDark);
  const lapScreen = addBox(0.24, 0.16, 0.012, -0.33, 1.33, 0.18, matDark);
  lapScreen.rotation.x = -0.25;
  addBox(0.2, 0.12, 0.003, -0.33, 1.33, 0.188, matLED, false).rotation.x = -0.25;  // faint screen glow
  // photos from home, on Velcro (left wall area, viewer's right)
  const PHOTO_Z = 0.045;                                    // code mode only (Forma photos are in the props GLB)
  addBox(0.10, 0.14, 0.004, 0.30, 1.46, PHOTO_Z, matPhotoA, false).rotation.z = 0.08;
  addBox(0.12, 0.09, 0.004, 0.31, 1.30, PHOTO_Z, matPhotoB, false).rotation.z = -0.06;
}

// ---------- sleeping bag: static back half + two front flaps that open at the zip ----------
function bagSurface(th0, th1) {
  const g = new THREE.BufferGeometry(); const pos = []; const idx = [];
  for (let i = 0; i <= BAG.segH; i++) {
    const y = BAG.y0 + (BAG.y1 - BAG.y0) * i / BAG.segH;
    const taper = bagTaper(y), depth = bagDepth(y);
    for (let j = 0; j <= BAG.segA; j++) {
      const th = th0 + (th1 - th0) * j / BAG.segA;
      pos.push(BAG.rx * taper * Math.cos(th), y, BAG.zc + depth * Math.sin(th));
    }
  }
  for (let i = 0; i < BAG.segH; i++) for (let j = 0; j < BAG.segA; j++) {
    const a = i * (BAG.segA + 1) + j, b = a + BAG.segA + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  g.userData.rest = Float32Array.from(pos);
  return g;
}
const bagBack = new THREE.Mesh(bagSurface(Math.PI, 2 * Math.PI), matBag); pod.add(bagBack);
const flapL = new THREE.Mesh(bagSurface(Math.PI / 2, Math.PI), matBag); pod.add(flapL);   // x < 0 side
const flapR = new THREE.Mesh(bagSurface(0, Math.PI / 2), matBag); pod.add(flapR);         // x > 0 side
for (const m of [bagBack, flapL, flapR]) m.add(new THREE.LineSegments(new THREE.WireframeGeometry(m.geometry), matWire));
const zipPull = POD_SRC === 'code' ? addBox(0.03, 0.05, 0.02, 0, BAG.y1, BAG.zc + bagDepth(BAG.y1) + 0.01, matDark, false)
  : (() => { const g = new THREE.Group(); g.position.set(0, BAG.y1, BAG.zc + bagDepth(BAG.y1) + 0.01); pod.add(g); return g; })();
// straps that tie the bag to the wall (sides only, so the zip can open)
if (POD_SRC === 'code') for (const y of [0.55, 1.15]) for (const s of [-1, 1]) addBox(0.05, 0.05, 0.14, s * (BAG.rx + 0.02), y, 0.11, matDark, false);

// ---------- FLOAT letters (Forma GLB: Archivo Black w125, 15 mm cap, 3 mm deep; lie flat on the page, top toward -Z) ----------
const FLOAT_X = [-0.0405, -0.0225, -0.0015, 0.0205, 0.0405];
const letters = [];
const lettersLoaded = new GLTFLoader().loadAsync('./assets/wys_ar01_float_letters_v001.glb').then((g) => {
  [...'FLOAT'].forEach((ch, i) => {
    const m = g.scene.getObjectByName('L_' + ch);
    const mat = new THREE.MeshStandardMaterial({ color: ICE, emissive: new THREE.Color('#24465c'), roughness: 0.35, metalness: 0.1, transparent: true, opacity: 0 });
    mat.clippingPlanes = PAGE_CLIP;                 // (Material.clone would copy the planes; this keeps the live one)
    m.traverse(o => { if (o.isMesh) o.material = mat; });
    m.position.set(0, 0, 0);
    const holder = new THREE.Group(); holder.add(m); holder.userData.mat = mat; holder.visible = false; worldRoot.add(holder); letters[i] = holder;
  });
  return { floatLetters: letters.length };
});
function applyLetters(p) {
  const w = p.t / 1000;
  letters.forEach((h, i) => { if (!h) return;
    const f = p.floatL[i], sd = i * 1.7, u = f.u;
    h.visible = f.op > 0.002; h.userData.mat.opacity = f.op;
    h.position.set(FLOAT_X[i] * (1 + 0.18 * u) - 0.085 * f.aside, 0.003 + 0.02 * u + 0.002 * Math.sin(w * 0.9 + sd) * u, 0.006 * Math.sin(w * 0.5 + sd) * u - 0.03 * f.aside);
    h.rotation.set(deg(50) * u + deg(4) * Math.sin(w * 0.7 + sd) * u, deg(10) * Math.sin(w * 0.45 + sd) * u, deg(6) * Math.sin(w * 0.6 + 2 * sd) * u);
    h.scale.setScalar(1 - 0.3 * f.aside);
  });
}

// ---------- +5 cm: ruler beside the floating astronaut + translucent Earth body 5 cm shorter (pod-local, metres) ----------
const RULER_BASE = new THREE.Vector3(0.53, 0.14, 0.54), GHOST_AT = new THREE.Vector3(0.72, 0.14, 0.54), ORBIT_H = 1.75, EARTH_H = 1.70;
const matRuler = new THREE.MeshBasicMaterial({ color: ICE_LIGHT, transparent: true, opacity: 0, toneMapped: false });
const matBand = new THREE.MeshBasicMaterial({ color: ICE, transparent: true, opacity: 0, toneMapped: false });
// shaded (not flat) and 60 % so the body keeps its form on a bright camera image; depthWrite: only its front surface shows
const matGhost = new THREE.MeshStandardMaterial({ color: new THREE.Color('#1f4e72'), emissive: new THREE.Color('#0d2436'), roughness: 0.6, metalness: 0, transparent: true, opacity: 0, depthWrite: true });   // deep blue: darker than the ice-blue page (light-on-light vanished)
for (const m of [matRuler, matBand, matGhost]) m.clippingPlanes = PAGE_CLIP;
const rulerGroup = new THREE.Group(); rulerGroup.position.copy(RULER_BASE); rulerGroup.visible = false; pod.add(rulerGroup);
const rulerBar = new THREE.Mesh(new THREE.BoxGeometry(0.014, 1, 0.014).translate(0, 0.5, 0), matRuler); rulerGroup.add(rulerBar);
const ticks = [];
for (let h = 0; h <= ORBIT_H + 1e-6; h += 0.25) { const tk = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.008, 0.01), matRuler); tk.position.y = h; rulerGroup.add(tk); ticks.push(tk); }
const band = new THREE.Mesh(new THREE.BoxGeometry(0.12, ORBIT_H - EARTH_H, 0.02), matBand); band.position.y = (ORBIT_H + EARTH_H) / 2; rulerGroup.add(band);
const orbitMark = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.008, 0.008), matRuler); orbitMark.position.set(-0.09, ORBIT_H, 0); rulerGroup.add(orbitMark);   // to the astronaut
const earthMark = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.008, 0.008), matRuler); earthMark.position.set(0.09, EARTH_H, 0); rulerGroup.add(earthMark);   // to the Earth ghost
const ghostRoot = new THREE.Group(); ghostRoot.position.copy(GHOST_AT); ghostRoot.rotation.y = -Math.PI / 2; ghostRoot.visible = false; pod.add(ghostRoot);   // profile, facing the ruler (-X): ~0.25 m wide instead of ~1 m with arms out
const ghostLoaded = new GLTFLoader().loadAsync('./assets/wys_shared_human_cc0_v001.glb').then((gltf) => {
  // same body, bind pose (standing), facing +Z, feet at 0, 1.70 m: "on Earth", 5 cm shorter
  const model = gltf.scene; const bonesG = {};
  model.traverse(o => { if (o.isBone) bonesG[o.name.replace(/\./g, '')] = o; if (o.isSkinnedMesh) { o.material = matGhost; o.frustumCulled = false; o.renderOrder = 2; } });
  const skm = model.getObjectByProperty('isSkinnedMesh', true);
  const measure = () => { model.updateMatrixWorld(true); skm.skeleton.update(); skm.computeBoundingBox(); return new THREE.Box3().setFromObject(model, true); };
  model.updateMatrixWorld(true);
  const toe = new THREE.Vector3(), ankle = new THREE.Vector3(); bonesG['toeL'].getWorldPosition(toe); bonesG['footL'].getWorldPosition(ankle);
  const fwd = toe.sub(ankle).setY(0).normalize(); model.rotation.y = -Math.atan2(fwd.x, fwd.z);
  const b1 = measure(); model.scale.setScalar(EARTH_H / (b1.max.y - b1.min.y));
  const b2 = measure(); model.position.set(-(b2.min.x + b2.max.x) / 2, -b2.min.y, -(b2.min.z + b2.max.z) / 2);
  const b3 = measure(); ghostRoot.add(model);
  return { ghostHeight: +(b3.max.y - b3.min.y).toFixed(3) };
});
function applyRuler(p) {
  const r = p.ruler;
  rulerGroup.visible = r.bar > 0.001; ghostRoot.visible = r.ghost > 0.001;
  rulerBar.scale.y = Math.max(1e-4, ORBIT_H * r.bar);
  for (const tk of ticks) tk.visible = tk.position.y <= ORBIT_H * r.bar + 1e-6;
  matRuler.opacity = 0.95 * Math.min(1, r.bar * 3);
  const pulse = 0.75 + 0.25 * Math.sin(p.t / 1000 * Math.PI * 2 * 0.6);
  matBand.opacity = r.label * pulse; band.visible = orbitMark.visible = earthMark.visible = r.label > 0.001;
  matGhost.opacity = 0.72 * r.ghost;
}

// ---------- hairline labels (DOM + SVG, projected from pod-local anchors every frame) ----------
const LABELS = [
  { id: 'bag', text: 'SLEEPING BAG · TIED TO THE WALL', at: [0.31, 1.15, 0.15], off: [64, 40], beat: 0 },
  { id: 'vent', text: 'AIR VENT', at: [-0.27, 1.80, 0.09], off: [-56, -44], beat: 1 },
  { id: 'laptop', text: 'LAPTOP', at: [-0.33, 1.04, 0.26], off: [-60, 34], beat: 2 },
  { id: 'photos', text: 'PHOTOS FROM HOME · VELCRO', at: [0.30, 1.79, 0.045], off: [44, -52], beat: 3 },
  { id: 'plus5', text: '+5 cm', at: [0.59, (ORBIT_H + EARTH_H) / 2 + 0.14, 0.54], off: [36, -30], beat: 'ruler' },
  { id: 'earth', text: 'ON EARTH', at: [0.72, 1.86, 0.54], off: [24, -54], beat: 'ruler' },
];
const _v = new THREE.Vector3();
let labelEls = null;
function buildLabels() {
  const root = document.getElementById('labels'); if (!root) return;
  const svg = document.getElementById('hair');
  labelEls = LABELS.map(l => {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); line.setAttribute('class', 'hl'); svg.appendChild(line);
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); dot.setAttribute('r', '2.5'); dot.setAttribute('class', 'hd'); svg.appendChild(dot);
    const div = document.createElement('div'); div.className = 'lab' + (l.id === 'plus5' ? ' big' : ''); div.textContent = l.text; root.appendChild(div);
    return { l, line, dot, div, state: { shown: false, x: 0, y: 0, len: 0 } };
  });
}
function updateLabels(p, hidden) {
  if (!labelEls) return;
  const rect = r3.renderer.domElement.getBoundingClientRect(), W = window.innerWidth;
  for (const e of labelEls) {
    const b = e.l.beat === 'ruler' ? { line: p.ruler.label, text: p.ruler.label } : p.labels[e.l.beat];
    _v.set(e.l.at[0], e.l.at[1], e.l.at[2]); pod.localToWorld(_v); _v.project(r3.camera);
    const ok = !hidden && b.line > 0.001 && _v.z < 1;
    const ax = rect.left + (_v.x + 1) / 2 * rect.width, ay = rect.top + (1 - _v.y) / 2 * rect.height;
    const bw = e.div.offsetWidth, bh = e.div.offsetHeight, H = window.innerHeight;
    let ly = Math.min(H - 70 - bh / 2, Math.max(56 + bh / 2, ay + e.l.off[1]));   // clear of the caption and note bars
    let left = e.l.off[0] < 0 ? ax + e.l.off[0] - bw : ax + e.l.off[0];
    left = Math.min(W - 8 - bw, Math.max(8, left));
    const lx = e.l.off[0] < 0 ? left + bw : left;                                  // hairline meets the box edge nearest the anchor
    const ex = ax + (lx - ax) * b.line, ey = ay + (ly - ay) * b.line;
    e.line.setAttribute('x1', ax); e.line.setAttribute('y1', ay); e.line.setAttribute('x2', ex); e.line.setAttribute('y2', ey);
    e.dot.setAttribute('cx', ax); e.dot.setAttribute('cy', ay);
    e.line.style.opacity = e.dot.style.opacity = ok ? 1 : 0;
    e.div.style.opacity = ok ? b.text : 0;
    e.div.style.transform = `translate(${left}px, ${ly - bh / 2}px)`;
    e.state = { shown: ok && b.text > 0.5, x: Math.round(left), y: Math.round(ly - bh / 2), w: bw, h: bh, len: Math.round(Math.hypot(ex - ax, ey - ay)), ax: Math.round(ax), ay: Math.round(ay) };
  }
}

function applyFlaps(p) {
  const zipY = BAG.y1 - (BAG.y1 - BAG.y0 + 0.08) * clamp01(p.zip);
  for (const [mesh, side] of [[flapL, -1], [flapR, 1]]) {
    const g = mesh.geometry, rest = g.userData.rest, arr = g.attributes.position.array;
    for (let v = 0; v < arr.length; v += 3) {
      const x = rest[v], y = rest[v + 1], z = rest[v + 2];
      const open = clamp01((y - zipY) / 0.28) * p.flap * 1.45;            // open above the pull
      const hx = side * BAG.rx * bagTaper(y) * 0.97, hz = BAG.zc;          // hinge follows the bag's taper
      const dx = x - hx, dz = z - hz;
      // open by `open`, but never past the pod side wall: fabric presses against the wall
      const lim = POD.w / 2 - 0.035;
      const rot = (a) => { const c = Math.cos(side * a), s = Math.sin(side * a); return [hx + dx * c + dz * s, hz - dx * s + dz * c]; };
      let a = open, r = rot(a);
      if (Math.abs(r[0]) > lim) { let lo = 0, hi = open; for (let it = 0; it < 10; it++) { const m = (lo + hi) / 2; if (Math.abs(rot(m)[0]) > lim) hi = m; else lo = m; } a = lo; r = rot(a); }
      arr[v] = r[0]; arr[v + 1] = y; arr[v + 2] = r[1];
    }
    g.attributes.position.needsUpdate = true; g.computeVertexNormals();
  }
  zipPull.position.y = Math.max(BAG.y0 - 0.06, zipY);
  zipPull.position.z = BAG.zc + bagDepth(Math.max(BAG.y0, Math.min(BAG.y1, zipY))) + 0.01;
}

// ---------- the sleeper: CC0 rigged human, posed in code ----------
const figure = new THREE.Group();                 // figure frame: Y up, faces +Z (out of the wall)
const figureHome = new THREE.Group(); figureHome.add(figure); pod.add(figureHome);
const bones = {}; const missing = new Set();
const rest = {};                                  // bone -> { q: rest local quat, pf: rest parent orientation in figure frame }

const matSkin = new THREE.MeshStandardMaterial({ color: '#2f5f9c', roughness: 0.7 });
matSkin.onBeforeCompile = (sh) => {               // polo blue torso, navy trousers, neutral skin head/hands (bind-pose height)
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;\nuniform float uHeadY; uniform float uHipY; uniform float uHandR;')
    .replace('vec4 diffuseColor = vec4( diffuse, opacity );',
      `vec3 base = diffuse;
       if (vBind.y < uHipY) base = vec3(0.07, 0.10, 0.17);
       if (vBind.y > uHeadY || length(vBind.xz) > uHandR) base = vec3(0.78, 0.68, 0.60);
       vec4 diffuseColor = vec4( base, opacity );`);
  sh.uniforms.uHeadY = { value: matSkin.userData.headY ?? 0.72 };
  sh.uniforms.uHipY = { value: matSkin.userData.hipY ?? -0.05 };
  sh.uniforms.uHandR = { value: matSkin.userData.handR ?? 0.47 };
};
matSkin.customProgramCacheKey = () => 'wys-polo-v1';
for (const m of [matPanel, matDark, matLED, matBag, matPhotoA, matPhotoB, matLine, matWire, matSkin]) m.clippingPlanes = PAGE_CLIP;

const deg = THREE.MathUtils.degToRad;
const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qi = new THREE.Quaternion();

// rotate a bone about figure-frame axes, starting from its rest pose
function setBone(name, rots) {
  name = name.replace(/\./g, ''); const b = bones[name]; if (!b) { missing.add(name); return; }
  const r = rest[name]; _q.identity();
  for (const [axis, angle] of rots) { _q2.setFromAxisAngle(AX[axis], angle); _q.premultiply(_q2); }
  _qi.copy(r.pf).invert();
  b.quaternion.copy(_qi).multiply(_q).multiply(r.pf).multiply(r.q);
}

// FIG. 1 neutral body posture (NASA Skylab/STS-57), arms start tucked down
function applyPose(p) {
  const lerp = THREE.MathUtils.lerp;
  const sh = p.arm.shoulder, el = p.arm.elbow, wr = p.arm.wrist, br = p.breathe;
  const lag = p.drift.lag;
  // trunk and head: slight forward flex, breathing
  setBone('spine.001', [['x', deg(4 + 0.6 * br)]]);
  setBone('spine.002', [['x', deg(6 + 0.8 * br)]]);
  setBone('spine.003', [['x', deg(4)]]);
  setBone('spine.004', [['x', deg(14)]]);
  setBone('spine.005', [['x', deg(10 + 2 * p.idle.a)]]);
  // arms: from tucked at the sides to floating forward to about shoulder height
  for (const [s, side] of [['L', 1], ['R', -1]]) {
    const flex = lerp(deg(30), deg(50), sh) + deg(4) * lag;
    const abd = lerp(deg(-34), deg(-27), sh) + deg(2) * p.idle.b;
    setBone(`upper_arm.${s}`, [['z', side * abd], ['x', -flex]]);
    setBone(`forearm.${s}`, [['x', -lerp(deg(95), deg(40), el) - deg(4) * lag]]);
    setBone(`hand.${s}`, [['x', lerp(deg(0), deg(14), wr)], ['z', side * lerp(0, deg(6), wr)]]);
  }
  // legs: hips and knees bent, feet pointed (constant: already neutral inside the bag)
  for (const [s, side] of [['L', 1], ['R', -1]]) {
    setBone(`thigh.${s}`, [['z', side * deg(5)], ['x', -deg(38)]]);
    setBone(`shin.${s}`, [['x', deg(48)]]);
    setBone(`foot.${s}`, [['x', deg(28)]]);
  }
}

// ---------- apply a full pose (pure state -> scene) ----------
let humanReady = false;
function apply(p) {
  glowMat.opacity = p.glow;
  podRoot.position.y = THREE.MathUtils.lerp(-0.075, 0, p.rise);
  podTilt.rotation.set(deg(1.6) * p.riseTilt, 0, deg(-1.1) * p.riseTilt);
  applyFlaps(p); applyLetters(p); applyRuler(p);
  for (const m of ledMats) { m.emissive.copy(LED_BLUE).lerp(WHITE, p.led); m.color.copy(LED_BLUE).lerp(WHITE, p.led); m.emissiveIntensity = 1.0 + 1.2 * p.led; }   // white base + 2.2 glow washed the blue out
  hemi.color.copy(HEMI_NIGHT).lerp(HEMI_MORNING, p.led); hemi.intensity = 0.55 + 0.2 * p.led;
  if (humanReady) {
    applyPose(p);
    figureHome.position.set(2.8 * p.exit, p.drift.y + 0.004 * p.idle.a + 0.25 * p.exit, p.drift.z + 0.06 * Math.sin(Math.PI * p.exit));
    figureHome.rotation.set(p.drift.pitch + deg(0.6) * p.idle.b, p.drift.yaw - deg(25) * p.exit, p.drift.roll + deg(0.5) * p.idle.a - deg(8) * p.exit);
    figureHome.visible = p.exit < 0.995;
  }
}

// ---------- load the human, orient by its own feet, scale to 1.75 m ----------
const humanLoaded = new GLTFLoader().loadAsync('./assets/wys_shared_human_cc0_v001.glb').then((gltf) => {
  const model = gltf.scene;
  model.traverse(o => { if (o.isBone) bones[o.name.replace(/\./g, '')] = o; if (o.isSkinnedMesh) { o.material = matSkin; o.frustumCulled = false; } });
  // measure and orient the model on its own (no parent: world space = model space),
  // so the pod's rotation and scale can't distort the numbers
  const skm = model.getObjectByProperty('isSkinnedMesh', true);
  const measure = () => { model.updateMatrixWorld(true); skm.skeleton.update(); skm.computeBoundingBox(); return new THREE.Box3().setFromObject(model, true); };
  // face +Z: forward = toe - ankle (foot bone head), horizontal
  model.updateMatrixWorld(true);
  const toe = new THREE.Vector3(), ankle = new THREE.Vector3();
  bones['toeL'].getWorldPosition(toe); bones['footL'].getWorldPosition(ankle);
  const fwd = toe.sub(ankle).setY(0).normalize();
  model.rotation.y = -Math.atan2(fwd.x, fwd.z);                 // rotate forward onto +Z
  // measure and scale to 1.75 m, feet at 0, centred
  const box = measure();
  const h = box.max.y - box.min.y;
  const sc = HUMAN_H / h; model.scale.setScalar(sc);
  const box2 = measure();
  model.position.set(-(box2.min.x + box2.max.x) / 2, -box2.min.y, -(box2.min.z + box2.max.z) / 2);
  const box3 = measure();
  const dims = box3.getSize(new THREE.Vector3()).toArray().map(v => +v.toFixed(3));
  figure.add(model); figure.updateMatrixWorld(true);
  // colour bands in bind-pose (mesh-local) units
  const sk = model.getObjectByProperty('isSkinnedMesh', true);
  sk.geometry.computeBoundingBox(); const gb = sk.geometry.boundingBox;
  const gh = gb.max.y - gb.min.y;
  matSkin.userData.headY = gb.min.y + gh * 0.86;
  matSkin.userData.hipY = gb.min.y + gh * 0.50;
  matSkin.userData.handR = Math.max(Math.abs(gb.min.z), Math.abs(gb.max.z), Math.abs(gb.min.x), Math.abs(gb.max.x)) * 0.80;
  // rest data for posing in the figure frame
  const fInv = new THREE.Quaternion(); figure.getWorldQuaternion(fInv); fInv.invert();
  for (const [name, b] of Object.entries(bones)) {
    const pq = new THREE.Quaternion(); b.parent.getWorldQuaternion(pq);
    rest[name] = { q: b.quaternion.clone(), pf: fInv.clone().multiply(pq) };
  }
  // inside the bag: pelvis near the bag's middle, back toward the wall
  figure.position.set(0, 0.10, 0.12);
  humanReady = true;
  return { rawHeight: +h.toFixed(3), scale: +sc.toFixed(3), dimsAfter: dims, forward: fwd.toArray().map(v => +v.toFixed(3)), tris: sk.geometry.index.count / 3 };
});
const loaded = Promise.all([humanLoaded, podShellLoaded, lettersLoaded, ghostLoaded]).then(([info, podInfo, li, gi]) => ({ ...info, podShell: POD_SRC, ...(podInfo || {}), ...li, ...gi }));

// ---------- resize ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h);
  if (!CAM) {                                       // default view: keep the approved framing at aspect >= 0.75, pull back on narrow phones
    const pull = Math.max(1, 0.75 / camera.aspect) ** 0.7;
    camera.position.copy(CAM0).sub(CAM_AT).multiplyScalar(pull).add(CAM_AT);
  }
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

// ---------- run ----------
// the page cut-off plane follows the page (in AR the page moves with the tracked target)
const _n = new THREE.Vector3(), _p = new THREE.Vector3();
function updateClip() { worldRoot.updateMatrixWorld(true); _n.set(0, 1, 0).transformDirection(worldRoot.matrixWorld); worldRoot.getWorldPosition(_p); PAGE_CLIP[0].setFromNormalAndCoplanarPoint(_n, _p); }

const $ = (id) => document.getElementById(id);
const AR_WANTED = MODE === 'exp' && QS.get('ar') !== '0';
const state = { phase: MODE === 'preview' ? 'preview' : 'loading', zipAt: MODE === 'preview' ? T.zipA : Infinity, rulerAt: Infinity, ar: false, tracking: false, card: false, answer: null };
const audio = MODE === 'exp' ? createAudio('./assets/audio/') : null;
let r3 = { renderer, scene, camera };             // MindAR swaps in its renderer/scene/camera
let t0 = null;

// captions: CAPCOM lines (bottom) and the script's narrative captions (top)
const VO_DUR = { n1: 2.64, n2: 3.52, n3: 7.92, n4: 4.72, n5: 7.36, n6: 3.44 };
const CAPS = VO.map(v => ({ a: v.cue * 1000, b: (v.cue + VO_DUR[v.id] + 0.4) * 1000, text: v.text }));
const NOTES = [{ a: 2000, b: 5600, text: '06:00. The light comes on blue before the voice does.' },
  { a: 21000, b: 26500, text: 'Your arms drift up in front of your face, the way they did all night.' },
  { a: 66000, b: 72500, text: 'You unzip.' }];
const textAt = (list, t) => { for (const c of list) if (t >= c.a && t < c.b) return c.text; return ''; };
function setText(id, txt) { const el = $(id); if (el && el.textContent !== txt) { el.textContent = txt; el.classList.toggle('on', !!txt); } }
function status(msg) { setText('status', msg || ''); }

function clockMs() {
  if (MODE === 'preview') { const now = performance.now(); if (t0 === null) t0 = now; return now - t0; }
  return audio.started ? audio.now() : 0;
}
function beginTimeline() {
  if (state.phase === 'running') return;
  audio.start(); state.phase = 'running'; state.zipAt = Infinity; state.rulerAt = Infinity; state.card = false;
}
function showRuler(t) { if (state.rulerAt !== Infinity) return; state.rulerAt = t; $('plus5btn').hidden = true; }
function doZip(t) {
  if (state.zipAt !== Infinity) return;
  state.zipAt = Math.max(t, 40000); audio.zip(state.zipAt); $('unzip').hidden = true;
}
function tick() {
  const t = clockMs();
  if (state.phase === 'running') {
    if (state.zipAt === Infinity) { $('unzip').hidden = t < 40000; if (t >= 50000) doZip(t); }   // TAP TO UNZIP, opens by itself at 0:50
    if (state.zipAt !== Infinity && state.rulerAt === Infinity) {             // +5 cm toggle after the drift; reveals itself 3 s later
      $('plus5btn').hidden = t < state.zipAt + 4500; if (t >= state.zipAt + 7500) showRuler(t); }
    $('fieldnote').classList.toggle('on', t >= 52000 && t < 59800);
    if (t >= 68000 && !state.place) { state.place = true; $('place-wrap').hidden = false; preloadRoom(); }
    if (t >= 73000 && !state.card) { state.card = true; $('card').hidden = false; }
    setText('caption', textAt(CAPS, t)); setText('note', textAt(NOTES, t));
  }
  // not unzipped yet: a far-future finite time (Infinity - Infinity = NaN would blank the flaps and the figure)
  const p = poseAt(t, state.zipAt === Infinity ? 1e12 : state.zipAt, state.rulerAt === Infinity ? 1e12 : state.rulerAt);
  apply(p); updateClip(); r3.renderer.render(r3.scene, r3.camera);
  updateLabels(p, state.ar && !state.tracking);
  window.__ar01.last = p; window.__ar01.t = t;
}
function loop() { tick(); requestAnimationFrame(loop); }

async function startAR() {
  const { MindARThree } = await import('mindar-image-three');
  const mindar = new MindARThree({ container: $('ar'), imageTargetSrc: './assets/wys_ar01_target_p11_11x9in_v001.mind',
    uiLoading: 'no', uiScanning: 'no', uiError: 'no', filterMinCF: 0.0001, filterBeta: 0.001 });
  const R = mindar.renderer;
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.localClippingEnabled = true;
  mindar.scene.add(lights);
  const anchor = mindar.addAnchor(0);               // target: image width = 1 unit, image in XY, +Z toward the camera
  worldRoot.rotation.set(Math.PI / 2, 0, 0);        // page plane (XZ, top = -Z) -> image plane (XY, top = +Y)
  worldRoot.scale.setScalar(1 / PAGE_W); page.visible = false;   // the real page replaces the printed-page texture
  anchor.group.add(worldRoot);
  anchor.onTargetFound = () => { state.tracking = true; status(''); if (state.phase !== 'running' && !state.card) beginTimeline(); };
  anchor.onTargetLost = () => { state.tracking = false; status('Point the camera at page 11'); };
  status('Point the camera at page 11');
  await mindar.start(); arCam = mindar;
  renderer.domElement.style.display = 'none';
  r3 = { renderer: R, scene: mindar.scene, camera: mindar.camera }; state.ar = true;
  window.__ar01.mindar = mindar;
}
async function onStart() {
  $('start').hidden = true; await audio.unlock(); audio.ui();
  if (AR_WANTED) {
    try { await startAR(); return; }
    catch (e) { console.warn('AR unavailable, playing on screen', e); state.arError = String(e); status('No camera available, so the pod plays on screen.'); setTimeout(() => status(''), 4000); }
  }
  beginTimeline();
}
function answer(a) {
  state.answer = a; audio.ui();
  try { localStorage.setItem('wys.ar1.couldyou', JSON.stringify({ answer: a, at: new Date().toISOString() })); } catch (e) {}
  $('card-q').hidden = true; $('card-done').hidden = false;
}
// ---------- PLACE IN ROOM / MAKE IT BIG: the empty pod at 1:1 (about 2 m) on a real wall ----------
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
  const mv = $('room-mv'); $('room').hidden = false;
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/wys_ar01_room_v001.glb');
  if (!IS_IOS && !mv.loaded) await new Promise(r => mv.addEventListener('load', r, { once: true }));
  state.roomOpen = true;
  if (mv.canActivateAR) { $('room-hint').textContent = IS_IOS ? 'Point at the floor. The pod is life size: about 2 m tall.' : 'Point at a wall. The pod is life size: about 2 m tall.'; await new Promise(r => setTimeout(r, 300)); mv.activateAR(); }
  else $('room-hint').textContent = 'MAKE IT BIG · drag to turn the pod. AR room placement needs a phone with AR.';
}
function closeRoom() { $('room').hidden = true; state.roomOpen = false; resumeCamera(); if (skipped) { skipped = false; $('start').hidden = false; } }

function restart() {
  audio.stop(); $('card').hidden = true; $('card-q').hidden = false; $('card-done').hidden = true;
  state.phase = 'idle'; state.zipAt = Infinity; state.rulerAt = Infinity; state.card = false; state.place = false; $('plus5btn').hidden = true; $('place-wrap').hidden = true; closeRoom();
  if (!state.ar || state.tracking) beginTimeline(); else status('Point the camera at page 11');
}

window.__ar01 = { ready: false, mode: MODE, state, poseAt, programs: () => renderer.info.programs.length, tris: () => renderer.info.render.triangles, calls: () => renderer.info.render.calls, info: null, last: null, t: 0,
  start: () => onStart(), unzip: () => doZip(clockMs()), plus5: () => showRuler(clockMs()), pod: () => pod, figureHome: () => figureHome, rulerGroup: () => rulerGroup, ghostRoot: () => ghostRoot,
  beats: () => ({ letters: letters.map(h => ({ y: +h.position.y.toFixed(4), op: +h.userData.mat.opacity.toFixed(3), visible: h.visible, tiltDeg: +(h.rotation.x * 180 / Math.PI).toFixed(1) })),
    labels: labelEls ? labelEls.map(e => ({ id: e.l.id, ...e.state })) : [], led: '#' + ledMats[ledMats.length - 1].emissive.getHexString(),
    figure: { x: +figureHome.position.x.toFixed(3), visible: figureHome.visible }, fieldNote: document.getElementById('fieldnote').classList.contains('on'),
    place: !document.getElementById('place-wrap').hidden, room: (() => { const mv = document.getElementById('room-mv'); return { open: !document.getElementById('room').hidden, loaded: !!(mv && mv.loaded), dims: mv && mv.loaded ? mv.getDimensions() : null, ar: !!(mv && mv.canActivateAR) }; })(),
    ruler: { visible: rulerGroup.visible, bar: +rulerBar.scale.y.toFixed(3), ghostVisible: ghostRoot.visible, ghostOp: +matGhost.opacity.toFixed(3), band: +matBand.opacity.toFixed(3) } }), audio: () => audio && audio.durations(),
  figureSize: () => { const sk = figure.getObjectByProperty("isSkinnedMesh", true); if (!sk) return null; sk.skeleton.update(); sk.computeBoundingBox(); const s = new THREE.Box3().setFromObject(sk, true).getSize(new THREE.Vector3()); return Math.max(s.x, s.y, s.z); } };
if (MODE === 'exp') {
  $('start-btn').addEventListener('click', onStart);
  $('unzip').addEventListener('click', () => doZip(clockMs()));
  $('plus5btn').addEventListener('click', () => showRuler(clockMs()));
  $('place').addEventListener('click', placeInRoom); $('place2').addEventListener('click', placeInRoom); $('room-close').addEventListener('click', closeRoom);
  buildLabels();
  $('ans-could').addEventListener('click', () => answer('I COULD'));
  $('ans-couldnt').addEventListener('click', () => answer("I COULDN'T"));
  $('restart').addEventListener('click', restart);
  $('exit').addEventListener('click', () => { audio.stop(); $('card').hidden = true; status('Back to the page. Orbit 02 is at 07:30.'); });
} else { for (const id of ['start', 'unzip', 'card', 'plus5btn', 'place-wrap', 'room']) { const el = $(id); if (el) el.hidden = true; } }

Promise.all([loaded, audio ? audio.loaded : null]).then(([info]) => {
  // prewarm: compile, then draw one frame of every state that uses a different program variant
  // (compile() alone misses the clipping-plane variants)
  renderer.compile(scene, camera);
  for (const t of [T.riseSettle, T.armsSettle, zipBeats(T.zipA).driftB]) { apply(poseAt(t)); updateClip(); renderer.render(scene, camera); }
  if (MODE === 'exp') for (const t of [5000, 62000]) { apply(poseAt(t, 42000, 50000)); updateClip(); renderer.render(scene, camera); }
  apply(poseAt(0, state.zipAt === Infinity ? 1e12 : state.zipAt));
  window.__ar01.info = { ...info, programsAfterPrewarm: renderer.info.programs.length, bones: Object.keys(bones).length, missingBones: [...missing] };
  window.__ar01.ready = true;
  if (MODE === 'exp') { state.phase = 'idle'; $('start-btn').disabled = false; $('start-btn').textContent = 'TAP TO START'; }
  requestAnimationFrame(loop);
}).catch((e) => { window.__ar01.error = String(e); console.error(e); const b = $('start-btn'); if (b) b.textContent = 'Could not load: ' + e.message; });

// ---------- SKIP TO 3D MODEL: skip the lesson -> the 3D model -> PLACE IN ROOM -> photo with the phone's own AR camera ----------
let skipped = false;
async function skipTo3D() {
  skipped = true; $('start').hidden = true;
  const mv = $('room-mv'); $('room').hidden = false; state.roomOpen = true;
  $('room-place').hidden = true; $('room-hint').textContent = 'Loading the 3D model…';
  await preloadRoom();
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/wys_ar01_room_v001.glb');
  try { await mv.updateComplete; } catch (e) {}
  const canAR = !!mv.canActivateAR;
  $('room-place').hidden = !canAR;
  $('room-hint').textContent = !canAR ? 'Drag to turn it. Room placement needs a phone with AR.'
    : IS_IOS ? 'Drag to turn it. Tap PLACE IN ROOM, then the white shutter button takes a photo with it.'
    : 'Drag to turn it. Tap PLACE IN ROOM, then take a screenshot for a photo with it.';
}
$('skip-btn').addEventListener('click', skipTo3D);
$('room-place').addEventListener('click', () => { pauseCamera(); $('room-mv').activateAR(); });
