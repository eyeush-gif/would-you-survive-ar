// AR3 COPY · "Your day, in five-minute blocks" (90 s) · built on the AR2 engine (pure timeline, page clip, hairline labels, MindAR, model-viewer).
// Scene units: metres. The printed page p.17 lies flat on y = 0 (300 x 240 mm), top of the page toward -Z.
// ISS: approved 2026-12-08 (05_3D_ASSETS/AR03_COPY/export/wys_ar03_iss_v001.glb), real metres, Y up, forward = -Z, starboard = +X.
// Call-and-response: from 0:35 CAPCOM reads 5 blocks; after each the script clock HOLDS until the reader taps COPY
// (6 s without a tap: "How copy?" once, then the block auto-accepts). The station keeps turning on real time while the clock holds.
// ?ar=0 on-screen without camera · ?fake=1 test clock (window.__ar03.fakeT = real ms, no audio) · &tap=1200 fake tap delay (ms after COPY shows)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createAudio, VO, HOW } from './ar03_audio.js';

// ---------- constants ----------
const SB = new THREE.Color('#2f5bff');                 // signal blue (book)
const RING_INK = new THREE.Color('#c9d8ff');           // pale signal blue: #2F5BFF on the blue stock is ~1.3:1, this one is measured in tests
const PAGE_W = 0.30, PAGE_D = 0.24;
const ISS_SCALE = 0.002;                               // 108 m across the arrays -> 22 cm on the book (stays inside the ring as it turns)
const ISS_Y = 0.085, RING_Y = 0.03, RING_R = 0.15, CENTRE = new THREE.Vector3(0, 0, -0.005);
const QS = new URLSearchParams(location.search);
const FAKE = QS.get('fake') === '1';
const FAKE_TAP = +(QS.get('tap') || 1200);
const deg = THREE.MathUtils.degToRad;

// ---------- math helpers ----------
const clamp01 = x => Math.min(1, Math.max(0, x));
const k = (t, a, b) => clamp01((t - a) / (b - a));
const easeInOut = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const easeOut = x => 1 - Math.pow(1 - x, 3);
const bump2 = (t, a, b) => (t <= a || t >= b) ? 0 : Math.pow(Math.sin(Math.PI * (t - a) / (b - a)), 2);
function overshoot(t, a, b, settle, over = 0.05) {
  if (t <= a) return 0;
  if (t < b) return (1 + over) * easeInOut(k(t, a, b));
  const u = (t - b) / (settle - b), damp = 3.2, w = Math.PI * 1.15;
  return 1 + over * Math.exp(-damp * u) * (Math.cos(w * u) + (damp / w) * Math.sin(w * u));
}

// ---------- the day: 12 chapter blocks on a 06:00 -> 06:00 ring (book chapter times) ----------
export const BLOCKS = [
  ['06:00', 'FLOAT', 'NODE 2', 'node2'], ['07:30', 'WIPE', 'NODE 3', 'node3'], ['09:00', 'COPY', 'DESTINY LAB', 'destiny'],
  ['10:30', 'FIX', 'OUTSIDE, TRUSS', 'truss'], ['12:00', 'STRAP', 'NODE 3', 'node3'], ['13:30', 'CRUMB', 'NODE 1', 'node1'],
  ['15:00', 'STARE', 'CUPOLA', 'cupola'], ['16:30', 'GROW', 'COLUMBUS', 'columbus'], ['18:00', 'SQUEEZE', 'NODE 1', 'node1'],
  ['19:30', 'CALL', 'NODE 2', 'node2'], ['21:00', 'HANG', 'NODE 2', 'node2'], ['22:30', 'HUM', null, null],
].map(([hhmm, verb, where, mod]) => ({ hhmm, verb, where, mod, h: +hhmm.slice(0, 2) + +hhmm.slice(3) / 60 }));
const MODULES = ['node1', 'node2', 'node3', 'destiny', 'columbus', 'kibo', 'cupola', 'truss', 'zarya', 'zvezda'];
const angOf = h => (h - 6) / 24 * Math.PI * 2;                     // 06:00 at the top of the page (-Z), clockwise seen from above
const ringPt = (h, r = RING_R, out = new THREE.Vector3()) => { const a = angOf(h); return out.set(CENTRE.x + r * Math.sin(a), RING_Y, CENTRE.z - r * Math.cos(a)); };
// the five read blocks (CAPCOM line, ring block or -1 = body icon, line cue ms); E = COPY shows, H = clock holds here until COPY
const lineDur = id => VO.find(v => v.id === id).dur * 1000;
export const TASKS = [['n4', 3, 36000], ['n5', 4, 42000], ['n6', 5, 48000], ['n7', 6, 53000], ['n8', -1, 58000]].map(([line, blk, L], i, a) => ({ line, blk, L,
  E: L + lineDur(line) + 200, H: Math.max(L + lineDur(line) + 200, i < a.length - 1 ? a[i + 1][2] - 400 : 63600) }));   // never hold before COPY shows

// ---------- pure timeline ----------
// acc[i] = script ms at which task i was accepted (Infinity = not yet)
export function stateAt(t, acc = [0, 0, 0, 0, 0]) {
  const S = {};
  S.glow = 0.3 + 0.3 * bump2(t, 200, 3000) + 0.15 * easeInOut(k(t, 10000, 13000));
  // 0:00-0:03 COPY x5 stacks up off the page, each copy paler; 0:10 dissolves upward
  S.dissolve = easeInOut(k(t, 10000, 11600));
  S.copies = [0, 1, 2, 3, 4].map(j => { const a = 200 + j * 300, u = easeOut(k(t, a, a + 800));
    return { u, op: u * (1 - 0.2 * j) * (1 - S.dissolve), y: 0.004 + 0.01 * j * u + 0.03 * S.dissolve }; });
  // 0:10-0:14 the station rises out of the page (weightless overshoot); it turns on real time (apply)
  S.rise = overshoot(t, 10000, 13200, 14400, 0.05);
  // 0:13-0:16 ring draws itself clockwise from 06:00
  S.ring = easeInOut(k(t, 13000, 16000));
  // the hand: 06:00 -> 09:00 at 0:16, then to each read block's time as it is accepted, then fast-forward 15:00 -> 06:00 at 1:10
  let h = 6 + 3 * easeInOut(k(t, 16000, 17600));
  TASKS.forEach((T, i) => { if (T.blk >= 0 && acc[i] !== Infinity) { const from = i ? BLOCKS[TASKS[i - 1].blk].h : 9; h += (BLOCKS[T.blk].h - from) * easeInOut(k(t, acc[i], acc[i] + 900)); } });
  h += 15 * easeInOut(k(t, 70000, 74000));
  S.hand = h; S.handOn = k(t, 16000, 16600);
  // blocks: FLOAT, WIPE ticked as the ring passes; COPY (09:00) pulses, done with "Copy." at 0:28; read blocks fill on accept; the rest fill as the hand passes
  S.fill = BLOCKS.map((B, i) => {
    if (i < 2) return easeOut(k(t, 15000 + i * 500, 15600 + i * 500));
    if (i === 2) return easeOut(k(t, 27600, 28200));
    const ti = TASKS.findIndex(T => T.blk === i);
    if (ti >= 0) return acc[ti] === Infinity ? 0 : easeOut(k(t, acc[ti], acc[ti] + 500));
    return k(h, B.h + 0.2, B.h + 0.9);
  });
  S.drawn = BLOCKS.map(B => k(S.ring * 24, B.h - 6, B.h - 5.6));   // block outline appears as the ring reaches it
  S.nowPulse = bump2((t - 16000) % 1600, 0, 1600) * (t > 16000 && t < 28200 ? 1 : 0);
  // which block is being talked about (label + hairline highlighted)
  S.now = t >= 16000 && t < 30000 ? 2 : -1;
  TASKS.forEach((T, i) => { if (T.blk >= 0 && t >= T.L && (acc[i] === Infinity || t < acc[i] + 1200)) S.now = T.blk; });
  // module glow: 1 s pulse on accept, then stays softly lit; fully lit by 1:14
  S.allLit = easeInOut(k(t, 70000, 74000));
  S.glowMod = {};
  for (const m of MODULES) S.glowMod[m] = 0.45 * S.allLit;
  const lit = (m, a) => { if (!m || a === Infinity) return; S.glowMod[m] = Math.max(S.glowMod[m], 1.6 * bump2(t, a, a + 1100) + 0.3 * k(t, a, a + 600)); };
  lit('destiny', 27600);
  TASKS.forEach((T, i) => { if (T.blk >= 0) lit(BLOCKS[T.blk].mod, acc[i]); });
  BLOCKS.forEach((B, i) => { if (i > 6) lit(B.mod, S.fill[i] > 0 ? 70000 + (B.h - 15) / 15 * 4000 : Infinity); });
  // labels + hairlines on while the ring is up; fade under the end cards
  S.labelsOn = S.ring > 0 ? 1 - k(t, 84000, 85000) : 0;
  S.lines = BLOCKS.map((B, i) => S.drawn[i] * (S.now === i ? 1 : 0.32) * (1 - k(t, 70000, 72000)) * (B.mod ? 1 : 0));
  // body icon (block 5): 0:58, the four points light with the words
  const tb = TASKS[4];
  S.body = k(t, tb.L, tb.L + 500) * (1 - k(t, 70000, 70800));
  S.pts = [1440, 2320, 3160, 4840].map(d => t >= tb.L + d);       // blood, eyes, saliva, meals: on the words of the N03-08 take
  S.clockOn = t >= 16200 && t < 85000;
  S.fieldnote = t >= 64000 && t < 71000 ? 'capcom' : t >= 80800 && t < 86000 ? 'week' : '';
  S.copyOn = t >= 27600 && t < 30200 || t >= 78500 && t < 80500;     // the reader's "Copy." (script captions)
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
const CAM0 = new THREE.Vector3(0.0, 0.47, 0.40), CAM_AT = new THREE.Vector3(0, 0.035, -0.005);
camera.position.copy(CAM0); camera.lookAt(CAM_AT);
const CAM = QS.get('cam');
if (CAM === 'top') { camera.position.set(0, 0.62, 0.02); camera.lookAt(0, 0, -0.005); }

scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const lights = new THREE.Group(); scene.add(lights);
lights.add(new THREE.HemisphereLight('#e3eaff', '#05081a', 0.7));
const key = new THREE.DirectionalLight('#ffffff', 2.0); key.position.set(0.3, 0.6, 0.4); lights.add(key);
const rim = new THREE.DirectionalLight(SB, 2.2); rim.position.set(-0.4, 0.2, -0.5); lights.add(rim);   // signal-blue rim light (script)

const tex = new THREE.TextureLoader().load('./assets/ar03/wys_ar03_page_p17_v001.png');
tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
const page = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W, PAGE_D), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
page.rotation.x = -Math.PI / 2;
const worldRoot = new THREE.Group(); worldRoot.add(page); scene.add(worldRoot);

const glowCanvas = document.createElement('canvas'); glowCanvas.width = glowCanvas.height = 128;
{ const g = glowCanvas.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(90,130,255,0.75)'); r.addColorStop(1, 'rgba(47,91,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }
const glowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glowCanvas), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), glowMat);
glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.002, CENTRE.z); worldRoot.add(glow);
const clipMat = (m) => { m.clippingPlanes = PAGE_CLIP; return m; };

// ---------- the station ----------
const gl = new GLTFLoader();
const parts = { mods: {} };
const issPivot = new THREE.Group(); issPivot.position.set(CENTRE.x, ISS_Y, CENTRE.z); worldRoot.add(issPivot);
const modelsLoaded = gl.loadAsync('./assets/ar03/wys_ar03_iss_v001.glb').then((g) => {
  const s = g.scene; s.scale.setScalar(ISS_SCALE);
  s.traverse(o => { if (o.isMesh) { o.material = clipMat(o.material.clone()); o.material.emissive = SB.clone(); o.material.emissiveIntensity = 0; } });
  issPivot.add(s); parts.iss = s; worldRoot.updateMatrixWorld(true);
  for (const m of MODULES) { const o = s.getObjectByName(m); if (o) { const meshes = []; o.traverse(x => { if (x.isMesh) meshes.push(x); }); parts.mods[m] = { obj: o, meshes, centre: new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).applyMatrix4(new THREE.Matrix4().copy(s.matrixWorld).invert()) }; } }
  // cupola_window glows with the cupola
  const cw = s.getObjectByName('cupola_window'); if (cw && parts.mods.cupola) cw.traverse(x => { if (x.isMesh) parts.mods.cupola.meshes.push(x); });
  return { issParts: s.children.length, modules: Object.keys(parts.mods).length };
});

// ---------- COPY x5 (Forma GLB, Archivo Black w125 15 mm cap), lying on the page, top toward -Z ----------
const COPY_X = [-0.0309, -0.0096, 0.0116, 0.0309];
const COPY_AT = new THREE.Vector3(0, 0, -0.01);
const copies = [];
const lettersLoaded = gl.loadAsync('./assets/ar03/wys_ar03_copy_letters_v001.glb').then((g) => {
  for (let j = 0; j < 5; j++) {
    const mat = clipMat(new THREE.MeshStandardMaterial({ color: RING_INK, emissive: SB, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.1, transparent: true, opacity: 0 }));
    const word = new THREE.Group(); word.userData.mat = mat; word.visible = false;
    [...'COPY'].forEach((ch, i) => { const m = g.scene.getObjectByName('L_' + ch).clone(); m.traverse(o => { if (o.isMesh) o.material = mat; }); m.position.set(COPY_X[i], 0, 0); word.add(m); });
    worldRoot.add(word); copies.push(word);
  }
  return { copies: copies.length };
});

// ---------- the ring: line (draws on), 5-minute ticks, 12 blocks, hand ----------
class Circle extends THREE.Curve { getPoint(u, out = new THREE.Vector3()) { return ringPt(6 + 24 * u, RING_R, out); } }
const ringMat = clipMat(new THREE.MeshStandardMaterial({ color: RING_INK, emissive: SB, emissiveIntensity: 0.6, roughness: 0.4 }));
const ringGeo = new THREE.TubeGeometry(new Circle(), 288, 0.0011, 4, true);
const ring = new THREE.Mesh(ringGeo, ringMat); worldRoot.add(ring);
const RING_IDX_PER_SEG = 4 * 6;
const tickGeo = new THREE.BoxGeometry(0.0007, 0.0007, 0.0045);
const ticks = new THREE.InstancedMesh(tickGeo, ringMat, 288);
{ const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  for (let i = 0; i < 288; i++) { const h = 6 + i / 12, big = i % 12 === 0; ringPt(h, RING_R + (big ? 0.0045 : 0.003), p);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -angOf(h)); sc.set(big ? 1.6 : 1, big ? 1.6 : 1, big ? 2 : 1); m.compose(p, q, sc); ticks.setMatrixAt(i, m); } }
ticks.count = 0; worldRoot.add(ticks);
const blockMeshes = BLOCKS.map((B) => {
  const curve = new (class extends THREE.Curve { getPoint(u, out = new THREE.Vector3()) { return ringPt(B.h + 0.08 + u * 0.84, RING_R, out); } })();
  const mat = clipMat(new THREE.MeshStandardMaterial({ color: RING_INK, emissive: SB, emissiveIntensity: 0.4, roughness: 0.4, transparent: true, opacity: 0 }));
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.0042, 6, false), mat); m.scale.set(1, 1, 1); worldRoot.add(m); return m;
});
const hand = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 16, 12), clipMat(new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })));
worldRoot.add(hand);
const handHalo = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.03), new THREE.MeshBasicMaterial({ map: glowMat.map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
handHalo.rotation.x = -Math.PI / 2; worldRoot.add(handHalo);
// hairlines: block -> the module where it happens (3D lines, updated as the station turns)
const lineMats = BLOCKS.map(() => new THREE.LineBasicMaterial({ color: RING_INK, transparent: true, opacity: 0, clippingPlanes: PAGE_CLIP }));
const hairs = BLOCKS.map((B, i) => { const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]); const l = new THREE.Line(g, lineMats[i]); worldRoot.add(l); return l; });

// ---------- apply state -> scene ----------
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
function apply(S, t, rt) {
  glowMat.opacity = S.glow;
  copies.forEach((w, j) => { const c = S.copies[j]; w.visible = c.op > 0.003; w.userData.mat.opacity = c.op;
    w.position.set(COPY_AT.x, c.y, COPY_AT.z - 0.004 * j * c.u); w.rotation.set(deg(28) * c.u, 0, 0); w.scale.setScalar(1 + 0.25 * S.dissolve); });
  // station: rises from under the page; one turn per 40 s on real time (keeps turning while the clock holds for COPY)
  issPivot.position.y = THREE.MathUtils.lerp(-0.09, ISS_Y, S.rise);
  issPivot.rotation.set(deg(2) * bump2(t, 10000, 14400), (rt / 40000) * Math.PI * 2, 0);
  issPivot.visible = S.rise > 0.001;
  for (const m in parts.mods) { const v = S.glowMod[m] || 0; for (const x of parts.mods[m].meshes) x.material.emissiveIntensity = v; }
  // ring
  ring.visible = S.ring > 0.002; ringGeo.setDrawRange(0, Math.floor(S.ring * 288) * RING_IDX_PER_SEG);
  ticks.count = Math.floor(S.ring * 288);
  blockMeshes.forEach((m, i) => { const f = S.fill[i], d = S.drawn[i], now = S.now === i;
    m.visible = d > 0.01; m.material.opacity = d * (0.38 + 0.62 * f);
    m.material.emissiveIntensity = 0.4 + 1.6 * f + (i === 2 ? 2.2 * S.nowPulse : 0) + (now ? 0.8 : 0);
    m.scale.setScalar(1); });
  ringPt(S.hand, RING_R, hand.position); hand.position.y += 0.002; hand.visible = S.handOn > 0.01; hand.scale.setScalar(S.handOn);
  handHalo.position.copy(hand.position); handHalo.material.opacity = 0.9 * S.handOn; handHalo.visible = hand.visible;
  // hairlines from each block to its module
  issPivot.updateMatrixWorld(true);
  hairs.forEach((l, i) => { const B = BLOCKS[i], o = S.lines[i]; l.visible = o > 0.01 && !!parts.mods[B.mod];
    if (!l.visible) return; lineMats[i].opacity = o;
    ringPt(B.h + 0.5, RING_R, _a); _b.copy(parts.mods[B.mod].centre); parts.iss.localToWorld(_b); worldRoot.worldToLocal(_b);
    const p = l.geometry.attributes.position; p.setXYZ(0, _a.x, _a.y, _a.z); p.setXYZ(1, _b.x, _b.y, _b.z); p.needsUpdate = true; });
}

// ---------- ring block labels (HTML) ----------
const _v = new THREE.Vector3();
let labelEls = null;
function buildLabels() {
  const root = document.getElementById('labels');
  labelEls = BLOCKS.map(B => { const d = document.createElement('div'); d.className = 'blk'; d.innerHTML = `${B.hhmm} ${B.verb}<span class="m"></span>`; root.appendChild(d); return { B, d, m: d.querySelector('.m'), state: {} }; });
}
function updateLabels(S, hidden) {
  if (!labelEls) return;
  const rect = r3.renderer.domElement.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
  labelEls.forEach((e, i) => {
    const on = !hidden && S.labelsOn > 0 && S.drawn[i] > 0.5;
    ringPt(e.B.h + 0.5, RING_R * 1.2, _v); worldRoot.localToWorld(_v); _v.project(r3.camera);
    const ok = on && _v.z < 1;
    const now = S.now === i;
    e.d.classList.toggle('done', S.fill[i] > 0.5); e.d.classList.toggle('now', now);
    const mtxt = now && e.B.where ? ' · ' + e.B.where : ''; if (e.m.textContent !== mtxt) e.m.textContent = mtxt;
    const bw = e.d.offsetWidth, bh = e.d.offsetHeight;
    let x = rect.left + (_v.x + 1) / 2 * rect.width - bw / 2, y = rect.top + (1 - _v.y) / 2 * rect.height - bh / 2;
    x = Math.min(W - 4 - bw, Math.max(4, x)); y = Math.min(H - 60 - bh, Math.max(50, y));
    e.d.style.opacity = ok ? S.labelsOn * (now ? 1 : 0.9) : 0; e.d.style.zIndex = now ? 2 : 1;
    e.d.style.transform = `translate(${x}px, ${y}px)`;
    e.state = { shown: ok, x: Math.round(x), y: Math.round(y), w: bw, h: bh, now };
  });
}

// ---------- resize / clip ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h);
  if (!CAM) { const pull = Math.max(1, 0.8 / camera.aspect) ** 1.05; /* portrait phones: the whole ring + labels in view */ camera.position.copy(CAM0).sub(CAM_AT).multiplyScalar(pull).add(CAM_AT); camera.lookAt(CAM_AT); }
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();
const _n = new THREE.Vector3(), _p = new THREE.Vector3();
function updateClip() { worldRoot.updateMatrixWorld(true); _n.set(0, 1, 0).transformDirection(worldRoot.matrixWorld); worldRoot.getWorldPosition(_p); PAGE_CLIP[0].setFromNormalAndCoplanarPoint(_n, _p); }

// ---------- experience ----------
const $ = (id) => document.getElementById(id);
const AR_WANTED = !FAKE && QS.get('ar') !== '0';
const FN = {
  capcom: ['FIELD NOTES · CAPCOM', 'CAPCOM', 'In Mission Control, one person usually talks to the crew: the CAPCOM, short for capsule communicator. The job is often done by an astronaut, so the voice in your ear knows the work.'],
  week: ['FIELD NOTES · THE WEEK', '5 days', 'The crew works a five-day week, planned on the ground. Saturday is cleaning day.'],
};
const NOTES = [{ a: 300, b: 5000, text: '09:00 GMT · ORBIT 03', mono: true }, { a: 5400, b: 10400, text: 'Your boss is four hundred kilometres below you.' }];
const state = { phase: 'loading', ar: false, tracking: false, held: 0, acc: [Infinity, Infinity, Infinity, Infinity, Infinity], shownAt: null, autoAt: null,
  howUsed: false, howUntil: 0, readerUntil: 0, played: new Set(), card: 0, answers: {}, startRt: 0 };
const audio = FAKE ? null : createAudio('./assets/ar03/audio/');
let r3 = { renderer, scene, camera };
const CAPS = VO.map(v => ({ a: v.cue * 1000, b: (v.cue + v.dur + 0.4) * 1000, text: v.text }));
const textAt = (list, t) => { for (const c of list) if (t >= c.a && t < c.b) return c; return null; };
function setText(id, txt) { const el = $(id); if (!el) return; if (txt && el.textContent !== txt) el.textContent = txt; el.classList.toggle('on', !!txt); }  // keep the old text while it fades out
function status(msg) { setText('status', msg || ''); }
function rawMs() { if (FAKE) return window.__ar03.fakeT || 0; return audio.started ? audio.now() : 0; }
function scriptMs(r) {
  if (state.phase !== 'running') return 0;
  let t = r - state.held;
  const p = TASKS.findIndex((T, i) => state.acc[i] === Infinity);
  if (p >= 0 && t >= TASKS[p].H) { state.held = r - TASKS[p].H; t = TASKS[p].H; }   // hold until COPY
  return t;
}
function beginTimeline() { if (state.phase === 'running') return; if (audio) audio.start(); state.phase = 'running'; state.held = 0; state.acc = state.acc.map(() => Infinity);
  state.shownAt = null; state.autoAt = null; state.howUsed = false; state.played.clear(); state.card = 0; }
function accept(i, t) {
  if (state.acc[i] !== Infinity) return;
  state.acc[i] = t; state.shownAt = null; state.autoAt = null; $('copy').hidden = true;
  state.readerUntil = rawMs() + 1600; if (audio) audio.ui();
}
let lastS = null;
function tick() {
  const r = rawMs(), t = scriptMs(r);
  if (state.phase === 'running') {
    // lines fire when the (holding) script clock reaches them
    for (const v of VO) if (!state.played.has(v.id) && t >= v.cue * 1000) { state.played.add(v.id); if (audio && t < v.cue * 1000 + 1500) audio.cue(v.id, 0); }
    // COPY: shows when the block has been read; fake mode taps on its own
    const p = TASKS.findIndex((T, i) => state.acc[i] === Infinity);
    if (p >= 0 && t >= TASKS[p].E) {
      if (state.shownAt === null) { state.shownAt = r; $('copy').hidden = false; }
      if (FAKE && r - state.shownAt >= FAKE_TAP) accept(p, t);
      else if (!FAKE && state.autoAt === null && r - state.shownAt >= 6000) {
        if (!state.howUsed) { state.howUsed = true; state.howUntil = r + 2400; if (audio) audio.cue('how', 0); state.autoAt = r + 2600; }
        else state.autoAt = r;
      }
      if (state.autoAt !== null && r >= state.autoAt) accept(p, t);
    }
    if (!state.card && t >= 86000) { state.card = 4; $('place-wrap').hidden = true; $('card').hidden = false; $('card-4').hidden = false; }
    $('place-wrap').hidden = !(t >= 75000 && t < 86000) || state.card > 0;
    if (t >= 74000 && !state.place) { state.place = true; preloadRoom(); }
    const c = state.howUntil > r ? HOW.text : (textAt(CAPS, t) || {}).text || ''; setText('caption', c);
    const n = textAt(NOTES, t); setText('note', n ? n.text : ''); $('note').classList.toggle('mono', !!(n && n.mono));
  }
  const S = stateAt(t, state.acc); lastS = S;
  setText('reader', (S.copyOn || state.readerUntil > r) && state.phase === 'running' ? 'Copy.' : '');
  $('clock').classList.toggle('on', S.clockOn); { const hh = Math.floor(S.hand % 24), mm = Math.floor((S.hand % 1) * 60 / 5 + 1e-6) * 5; setText('hhmm', String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0')); }
  $('body').classList.toggle('on', S.body > 0.5);
  ['blood', 'eyes', 'saliva', 'meals'].forEach((n, i) => { $('pt-' + n).classList.toggle('on', S.pts[i]); $('tx-' + n).classList.toggle('on', S.pts[i]); });
  const fn = FN[S.fieldnote]; if (fn) { setText('fn-tag', fn[0]); setText('fn-fig', fn[1]); setText('fn-body', fn[2]); } $('fieldnote').classList.toggle('on', !!fn);
  const rt = FAKE ? r : performance.now() - state.startRt;
  apply(S, t, rt); updateClip(); r3.renderer.render(r3.scene, r3.camera);
  updateLabels(S, state.ar && !state.tracking);
  window.__ar03.last = S; window.__ar03.t = t; window.__ar03.raw = r;
}
function loop() { tick(); requestAnimationFrame(loop); }

async function startAR() {
  const { MindARThree } = await import('mindar-image-three');
  const mindar = new MindARThree({ container: $('ar'), imageTargetSrc: './assets/ar03/wys_ar03_target_p23_11x9in_v001.mind',
    uiLoading: 'no', uiScanning: 'no', uiError: 'no', filterMinCF: 0.0001, filterBeta: 0.001 });
  const R = mindar.renderer;
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.localClippingEnabled = true;
  mindar.scene.add(lights);
  const anchor = mindar.addAnchor(0);
  worldRoot.rotation.set(Math.PI / 2, 0, 0); worldRoot.scale.setScalar(1 / PAGE_W); page.visible = false;
  anchor.group.add(worldRoot);
  anchor.onTargetFound = () => { state.tracking = true; status(''); if (state.phase !== 'running' && !state.card) beginTimeline(); };
  anchor.onTargetLost = () => { state.tracking = false; status('Point the camera at page 23'); };
  status('Point the camera at page 23');
  await mindar.start(); arCam = mindar;
  renderer.domElement.style.display = 'none';
  mindar.scene.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture;
  r3 = { renderer: R, scene: mindar.scene, camera: mindar.camera }; state.ar = true;
}
async function onStart() {
  $('start').hidden = true; await audio.unlock(); audio.ui();
  if (AR_WANTED) {
    try { await startAR(); return; }
    catch (e) { console.warn('AR unavailable, playing on screen', e); state.arError = String(e); status('No camera available, so the station plays on screen.'); setTimeout(() => status(''), 4000); }
  }
  beginTimeline();
}
function answer(q, a) {
  state.answers[q] = a; if (audio) audio.ui();
  try { localStorage.setItem('wys.ar3.couldyou' + q, JSON.stringify({ answer: a, at: new Date().toISOString() })); } catch (e) {}
  $('card-4').hidden = true; $('card-done').hidden = false; state.card = 5;
}
// PLACE IN ROOM / MAKE IT BIG: the station about 1.5 m long on the floor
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
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/ar03/wys_ar03_iss_room_v001.glb');
  if (!IS_IOS && !mv.loaded) await new Promise(r => mv.addEventListener('load', r, { once: true }));
  state.roomOpen = true;
  if (mv.canActivateAR) { $('room-hint').textContent = 'Point at the floor. The station is about 1.5 m long; the real one is the size of a football pitch.'; await new Promise(r => setTimeout(r, 300)); mv.activateAR(); }
  else $('room-hint').textContent = 'MAKE IT BIG · drag to turn the station. AR room placement needs a phone with AR.';
}
function closeRoom() { $('room').hidden = true; state.roomOpen = false; resumeCamera(); if (skipped) { skipped = false; $('start').hidden = false; } }
function restart() {
  if (audio) audio.stop();
  $('card').hidden = true; $('card-4').hidden = false; $('card-done').hidden = true; $('copy').hidden = true;
  state.phase = 'idle'; state.card = 0; state.place = false; closeRoom();
  if (!state.ar || state.tracking) beginTimeline(); else status('Point the camera at page 23');
}

window.__ar03 = { ready: false, fake: FAKE, state, stateAt, TASKS, BLOCKS, fakeT: 0, last: null, t: 0, programs: () => renderer.info.programs.length,
  tris: () => renderer.info.render.triangles, calls: () => renderer.info.render.calls, start: () => onStart(), tick: () => tick(), parts: () => parts,
  copy: () => { const p = TASKS.findIndex((T, i) => state.acc[i] === Infinity); if (p >= 0 && !$('copy').hidden) accept(p, window.__ar03.t); },
  labels: () => labelEls ? labelEls.map(e => ({ id: e.B.verb, ...e.state })) : [], missingAudio: () => audio ? audio.missing : null };
$('start-btn').addEventListener('click', onStart);
$('copy').addEventListener('click', () => { const p = TASKS.findIndex((T, i) => state.acc[i] === Infinity); if (p >= 0) accept(p, window.__ar03.t); });
$('place').addEventListener('click', placeInRoom); $('place2').addEventListener('click', placeInRoom); $('room-close').addEventListener('click', closeRoom);
for (const b of document.querySelectorAll('#card button[data-q]')) b.addEventListener('click', () => answer(+b.dataset.q, b.dataset.a));
$('restart').addEventListener('click', restart);
$('exit').addEventListener('click', () => { if (audio) audio.stop(); $('card').hidden = true; status('Back to the page. Orbit 04 is at 10:30.'); });
buildLabels();

Promise.all([modelsLoaded, lettersLoaded, audio ? audio.loaded : null]).then(([mi, li]) => {
  renderer.compile(scene, camera);
  const all = [0, 0, 0, 0, 0];
  for (const t of [2000, 12000, 20000, 40000, 60000, 72000]) { apply(stateAt(t, all), t, t); updateClip(); renderer.render(scene, camera); }
  apply(stateAt(0), 0, 0);
  window.__ar03.info = { ...mi, ...li, programsAfterPrewarm: renderer.info.programs.length };
  window.__ar03.ready = true; state.startRt = performance.now();
  if (FAKE) { $('start').hidden = true; state.phase = 'running'; }
  else { state.phase = 'idle'; $('start-btn').disabled = false; $('start-btn').textContent = 'TAP TO START'; }
  if (!FAKE) requestAnimationFrame(loop); else tick();
}).catch((e) => { window.__ar03 && (window.__ar03.error = String(e)); console.error(e); const b = $('start-btn'); if (b) b.textContent = 'Could not load: ' + e.message; });

// ---------- SKIP TO 3D MODEL: skip the lesson -> the 3D model -> PLACE IN ROOM -> photo with the phone's own AR camera ----------
let skipped = false;
async function skipTo3D() {
  skipped = true; $('start').hidden = true;
  const mv = $('room-mv'); $('room').hidden = false; state.roomOpen = true;
  $('room-place').hidden = true; $('room-hint').textContent = 'Loading the 3D model…';
  await preloadRoom();
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/ar03/wys_ar03_iss_room_v001.glb');
  try { await mv.updateComplete; } catch (e) {}
  const canAR = !!mv.canActivateAR;
  $('room-place').hidden = !canAR;
  $('room-hint').textContent = !canAR ? 'Drag to turn it. Room placement needs a phone with AR.'
    : IS_IOS ? 'Drag to turn it. Tap PLACE IN ROOM, then the white shutter button takes a photo with it.'
    : 'Drag to turn it. Tap PLACE IN ROOM, then take a screenshot for a photo with it.';
}
$('skip-btn').addEventListener('click', skipTo3D);
$('room-place').addEventListener('click', () => { pauseCamera(); $('room-mv').activateAR(); });
