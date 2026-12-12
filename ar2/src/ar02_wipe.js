// AR2 WIPE · "Follow the drop" (100 s) · built on the AR1 engine (audio clock, pure timelines, hairline labels, MindAR, model-viewer).
// Scene units: metres. The printed page p.13 lies flat on y = 0 (300 x 240 mm).
// Models (approved 2026-12-07, 05_3D_ASSETS/AR02_WIPE/export) are in the "wall" frame: Y up, front +Z, wall at z = 0, metres at 1:1.
// The wall group lies on the page (wall +Y -> page top, wall +Z -> up out of the page) at WALL_SCALE.
// ?ar=0 on-screen without camera · ?fake=1 test clock (window.__ar02.fakeT, no audio) · &flush=46000 FLUSH time in fake mode.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createAudio, VO } from './ar02_audio.js';

// ---------- constants ----------
const AQUA = new THREE.Color('#3fe0cf'), AQUA_LIGHT = new THREE.Color('#dffaf6');
const LOOP_INK = new THREE.Color('#0a2a27');       // dark ink on the aqua stock (aqua on aqua failed: < 1.3:1)
const PAGE_W = 0.30, PAGE_D = 0.24;
const WALL_SCALE = 0.12;                          // toilet ~0.87 m (lid open) -> ~10 cm on the page
const WALL_AT = new THREE.Vector3(0, 0, 0.04);    // wall origin on the page: loop centre lands in the empty middle of p.13
const QS = new URLSearchParams(location.search);
const FAKE = QS.get('fake') === '1';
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

// ---------- the water loop geometry (wall frame; same numbers as wys_ar02_loop_v001.forma) ----------
const RING = { cx: 0, cy: 0.5, R: 0.62, z: 0.055 };
const ST_ANG = [18, -54, -126, -198, -270];        // stations 1..5, clockwise (162 = -198, 90 = -270)
const ringPt = (aDeg, out = new THREE.Vector3()) => out.set(RING.cx + RING.R * Math.cos(deg(aDeg)), RING.cy + RING.R * Math.sin(deg(aDeg)), RING.z);
const STATIONS = ST_ANG.map(a => ringPt(a));
// funnel -> hose -> inlet spur -> station 1
const INLET = new THREE.CatmullRomCurve3([new THREE.Vector3(0.18, 0.74, 0.42), new THREE.Vector3(0.18, 0.62, 0.38), new THREE.Vector3(0.27, 0.42, 0.36),
  new THREE.Vector3(0.38, 0.5, 0.18), new THREE.Vector3(0.5, 0.64, 0.07), STATIONS[0].clone()]);

// ---------- pure timelines ----------
// f = FLUSH time (ms). The drop is at station k (k = 2..5) at f + 5 s * (k - 1); station 1 at f + 1.6 s.
export function stateAt(t, f = 1e12) {
  const S = {};
  S.glow = 0.30 + 0.30 * bump2(t, 200, 2700) + 0.10 * easeInOut(k(t, 12000, 16000));
  // 0:00-0:04 WIPE rises letter by letter; 0:02 a wipe sweeps left to right and erases P and E; 0:12 W I slide aside and fade
  S.sweep = k(t, 2000, 3500);                                        // 0..1 across the word
  const aside = easeInOut(k(t, 12000, 15000));
  S.letters = [0, 1, 2, 3].map(i => { const a = 200 + i * 220, u = easeInOut(k(t, a, a + 1800));
    const wiped = i >= 2 ? easeInOut(k(S.sweep, 0.45 + (i - 2) * 0.25, 0.75 + (i - 2) * 0.25)) : 0;
    return { u, aside, op: clamp01((t - a) / 600) * (1 - wiped) * (1 - aside), wiped }; });
  // 0:12-0:16 the UWMS rises out of the page (weightless overshoot), slight tilt on the way
  S.rise = overshoot(t, 12000, 15200, 16400, 0.05);
  S.riseTilt = bump2(t, 12000, 16400);
  S.lid = easeInOut(k(t, 15000, 16500));                              // lid swings open as it lands (air starts when the lid lifts)
  S.fanSpin = (k(t, 12000, 13500) * 0.6 + k(t, f, f + 800) * 1.4) * (1 - 0.7 * k(t, f + 4000, f + 9000));
  // labels: UWMS, FAN, FUNNEL, HOSE draw on 0:17-0:22; facts 0:19-0:28; all fade at 0:28 when the cabinet goes see-through
  S.labels = [0, 1, 2, 3].map(i => { const a = 17000 + i * 1300, out = 1 - k(t, 27400, 28200);
    return { line: easeOut(k(t, a, a + 600)) * out, text: k(t, a + 400, a + 900) * out }; });
  S.cabinet = 1 - 0.7 * easeInOut(k(t, 28000, 29500));               // to 30 % opacity
  S.internals = easeInOut(k(t, 28000, 29500));
  // 0:29-0:40 pipework draws itself, part by part (inlet, station1, pipe12, station2 ... pipe51)
  S.loopParts = [...Array(11)].map((_, i) => easeOut(k(t, 29000 + i * 950, 29000 + i * 950 + 900)));
  S.stationLabels = [1, 3, 5, 7, 9].map(i => { const a = 29000 + i * 950 + 500; return { line: easeOut(k(t, a, a + 500)), text: k(t, a + 300, a + 700) }; });
  S.counterOn = k(t, 29000, 29600);
  // FLUSH -> the drop travels the loop
  const d = { visible: t >= f && t < f + 20600, pos: new THREE.Vector3(), color: 0 };   // station 1 at +1.6 s, station 2 at +5 s, then every 5 s
  if (t >= f) {
    const u = (t - f) / 1000;
    if (u < 1.6) { INLET.getPointAt(easeInOut(clamp01(u / 1.6)), d.pos); d.pos.y += 0.06 * (1 - k(t, f, f + 500)); }
    else { const seg = u <= 5 ? (u - 1.6) / 3.4 : 1 + (u - 5) / 5;
      ringPt(ST_ANG[0] - 72 * Math.min(4, seg), d.pos); }
    d.color = clamp01((u - 4.6) / 1.2) * 0.5 + clamp01((u - 14.6) / 1.2) * 0.5;   // yellow -> pale yellow (boiled) -> clear (cleaned)
    d.wob = Math.sin(t / 160) * 0.08;
  }
  S.drop = d;
  // stations pulse as the drop passes (1 at +1.6 s, then +5, +10, +15, +20)
  S.pulse = [1600, 5000, 10000, 15000, 20000].map(dt => bump2(t, f + dt - 300, f + dt + 700));
  // side-drops join: SWEAT on the way 2 -> 3 (+7 s), BREATH on 3 -> 4 (+12 s)
  S.side = [[6000, 8000, -90], [11000, 13000, -162]].map(([a, b, ang]) => ({ u: easeInOut(k(t, f + a, f + b)), on: t >= f + a - 600 && t < f + b + 200, ang, lab: bump2(t, f + a - 600, f + b + 900) }));
  S.pct = Math.round(98 * easeInOut(k(t, f + 300, f + 20000)));
  S.fleck = easeInOut(k(t, f + 21000, f + 24000));                    // 2 % peels away
  S.fleckLab = bump2(t, f + 20800, f + 25500);
  S.fill = easeInOut(k(t, f + 19600, f + 21500));                     // pouch fills at station 5
  // the full pouch floats to the camera; the loop and the toilet fade; the water ball drifts in and wobbles
  const pa = Math.max(75000, f + 22000);
  S.pouchFly = easeInOut(k(t, pa, pa + 5000));
  S.sceneFade = 1 - easeInOut(k(t, pa + 3000, pa + 7000));
  S.ball = easeInOut(k(t, 86000, 90000));
  S.ballWob = Math.max(0, 1 - 0.5 * k(t, 90000, 100000));
  S.fieldnote = t >= f + 20500 && t < f + 27500 && t < pa + 200;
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
const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 10);
const CAM0 = new THREE.Vector3(0.0, 0.46, 0.24), CAM_AT = new THREE.Vector3(0, 0.02, -0.005);
camera.position.copy(CAM0); camera.lookAt(CAM_AT);
const CAM = QS.get('cam');
if (CAM === 'side') { camera.position.set(0.42, 0.10, 0.02); camera.lookAt(0, 0.04, -0.01); }

// soft studio reflections so the steel toilet reads as metal (without them metallic parts render near-black)
const envTex = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTex;
const lights = new THREE.Group(); scene.add(lights);
const hemi = new THREE.HemisphereLight('#dffaf6', '#06100f', 0.7); lights.add(hemi);
const key = new THREE.DirectionalLight('#ffffff', 2.0); key.position.set(0.25, 0.6, 0.45); lights.add(key);
const rim = new THREE.DirectionalLight(AQUA, 1.2); rim.position.set(-0.4, 0.25, -0.5); lights.add(rim);

const tex = new THREE.TextureLoader().load('./assets/ar02/wys_ar02_page_p13_v001.png');
tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
const page = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W, PAGE_D), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
page.rotation.x = -Math.PI / 2;
const worldRoot = new THREE.Group(); worldRoot.add(page); scene.add(worldRoot);

const glowCanvas = document.createElement('canvas'); glowCanvas.width = glowCanvas.height = 128;
{ const g = glowCanvas.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(63,224,207,0.7)'); r.addColorStop(1, 'rgba(63,224,207,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }
const glowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glowCanvas), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), glowMat);
glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.002, -0.02); worldRoot.add(glow);

// wall frame on the page
const wallRoot = new THREE.Group(); wallRoot.position.copy(WALL_AT); worldRoot.add(wallRoot);
const wall = new THREE.Group(); wall.rotation.x = -Math.PI / 2; wall.scale.setScalar(WALL_SCALE); wallRoot.add(wall);
const toiletRise = new THREE.Group(); wall.add(toiletRise);            // moves out of the page along wall +Z
const allMats = new Set();
const clipMat = (m) => { m.clippingPlanes = PAGE_CLIP; allMats.add(m); return m; };

// ---------- load models ----------
const gl = new GLTFLoader();
const parts = {};
function centreOn(obj, c) { obj.traverse(o => { if (o.isMesh) o.geometry.translate(-c.x, -c.y, -c.z); }); obj.position.add(c); }
const modelsLoaded = Promise.all(['uwms_v002', 'loop_v001', 'drop_pouch_v001', 'waterball_v001'].map(n => gl.loadAsync(`./assets/ar02/wys_ar02_${n}.glb`)))
  .then(([gT, gL, gD, gW]) => {
    // toilet: cabinet gets its own transparent material; internals hidden until the cabinet clears
    gT.scene.traverse(o => { if (!o.isMesh) return; o.material = o.material.clone(); clipMat(o.material); });
    toiletRise.add(gT.scene);
    for (const n of ['cabinet', 'internals', 'lid', 'blades', 'fan', 'funnel', 'hose', 'seat', 'tank', 'cradle', 'bowl', 'handholds']) parts[n] = gT.scene.getObjectByName(n);
    parts.cabinet.material.transparent = true; parts.internals.visible = false;
    // lid: pivot at its hinge (wall frame: x 0, y 0.53, z 0.035) so it can swing open
    const hinge = new THREE.Group(); hinge.position.set(0, 0.53, 0.035); gT.scene.add(hinge);
    parts.lid.position.sub(hinge.position); parts.lid.geometry.translate(0, 0, 0); hinge.add(parts.lid); parts.lidHinge = hinge;
    // fan blades spin about their own axis (wall x)
    { const bb = new THREE.Box3().setFromObject(parts.blades); centreOn(parts.blades, bb.getCenter(new THREE.Vector3())); }
    // loop: parts draw in order
    const loopOrder = ['inlet', 'station1', 'pipe12', 'station2', 'pipe23', 'station3', 'pipe34', 'station4', 'pipe45', 'station5', 'pipe51'];
    gL.scene.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.color.set(LOOP_INK); o.material.metalness = 0; o.material.roughness = 0.6; o.material.emissive = AQUA.clone(); o.material.emissiveIntensity = 0; clipMat(o.material); } });
    wall.add(gL.scene);
    parts.loop = loopOrder.map(n => gL.scene.getObjectByName(n));
    parts.loop.forEach((p, i) => { if (i % 2 === 1) { const bb = new THREE.Box3().setFromObject(p); centreOn(p, bb.getCenter(new THREE.Vector3())); } });
    // drop + side drops + fleck: each centred on itself; pouch parts as one group centred on the film
    gD.scene.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; clipMat(o.material); } });
    wall.add(gD.scene);
    for (const n of ['drop', 'side_sweat', 'side_breath', 'fleck']) { const p = gD.scene.getObjectByName(n); centreOn(p, new THREE.Box3().setFromObject(p).getCenter(new THREE.Vector3())); parts[n] = p; p.visible = false; }
    const pouch = new THREE.Group(); const pc = new THREE.Box3().setFromObject(gD.scene.getObjectByName('pouch_film')).getCenter(new THREE.Vector3());
    for (const n of ['pouch_film', 'pouch_water', 'pouch_label', 'straw', 'clamp']) { const p = gD.scene.getObjectByName(n); p.position.sub(pc); pouch.add(p); parts[n] = p; }
    wall.add(pouch); parts.pouch = pouch;
    { const w = parts.pouch_water; const bb = new THREE.Box3().setFromObject(w); const base = new THREE.Vector3(bb.getCenter(new THREE.Vector3()).x, bb.min.y, bb.getCenter(new THREE.Vector3()).z);
      w.geometry.translate(-base.x, -base.y, -base.z); w.position.add(base); }   // water scales up from the bottom of the pouch
    // water ball + cloth: one group centred on the cloth, enters at 1:26
    // only the see-through ball/beads are transparent: three draws transmission before the transparent list, so a 'transparent' cloth painted over the ball
    gW.scene.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = o.material.opacity < 1 || o.material.transmission > 0; clipMat(o.material); } });
    { const c = gW.scene.getObjectByName('cloth'); if (c) c.material.color.set('#123532'); }  // deep teal cloth: clear water on white measured 1.13:1, on this 3.96:1 (chosen 2026-12-08)
    const wb = new THREE.Group(); const wc = new THREE.Box3().setFromObject(gW.scene.getObjectByName('cloth')).getCenter(new THREE.Vector3());
    gW.scene.position.sub(wc); wb.add(gW.scene); wall.add(wb); parts.ballGroup = wb; parts.waterball = gW.scene.getObjectByName('waterball');
    { const b = parts.waterball; centreOn(b, new THREE.Box3().setFromObject(b).getCenter(new THREE.Vector3()).sub(gW.scene.position)); }
    return { toiletParts: gT.scene.children.length, loopParts: parts.loop.filter(Boolean).length };
  });

// WIPE letters (Forma GLB, Archivo Black w125 15 mm cap), lying on the page, top toward -Z
const WIPE_X = [-0.0264, -0.0079, 0.0072, 0.0264];
const WIPE_AT = new THREE.Vector3(0, 0, -0.035);
const letters = [];
const lettersLoaded = gl.loadAsync('./assets/ar02/wys_ar02_wipe_letters_v001.glb').then((g) => {
  [...'WIPE'].forEach((ch, i) => {
    const m = g.scene.getObjectByName('L_' + ch);
    const mat = clipMat(new THREE.MeshStandardMaterial({ color: AQUA, emissive: new THREE.Color('#0e4a44'), roughness: 0.35, metalness: 0.1, transparent: true, opacity: 0 }));
    m.traverse(o => { if (o.isMesh) o.material = mat; }); m.position.set(0, 0, 0);
    const h = new THREE.Group(); h.add(m); h.userData.mat = mat; h.visible = false; worldRoot.add(h); letters[i] = h;
  });
  return { letters: letters.length };
});
// the wipe itself: a thin glowing bar that sweeps across the word
const sweepMat = new THREE.MeshBasicMaterial({ color: AQUA_LIGHT, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
const sweepBar = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.03, 0.028), sweepMat); worldRoot.add(sweepBar);

// trail behind the drop
const TRAIL_N = 14;
const trailMat = clipMat(new THREE.MeshBasicMaterial({ color: LOOP_INK, transparent: true, opacity: 0.5, toneMapped: false, depthWrite: false }));
const trail = [...Array(TRAIL_N)].map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), trailMat.clone()); clipMat(m.material); m.visible = false; wall.add(m); return m; });
const trailHist = [];

// ---------- apply state -> scene ----------
const YELLOW = new THREE.Color('#ffd12e'), PALE = new THREE.Color('#fff1a8'), CLEAR = new THREE.Color('#bdf4ff');
const _c = new THREE.Color();
function apply(S, t) {
  glowMat.opacity = S.glow * (0.4 + 0.6 * S.sceneFade);
  // letters
  letters.forEach((h, i) => { if (!h) return; const L = S.letters[i], u = L.u, w = t / 1000, sd = i * 1.7;
    h.visible = L.op > 0.002; h.userData.mat.opacity = L.op;
    h.position.set(WIPE_AT.x + WIPE_X[i] - 0.09 * L.aside, 0.003 + 0.01 * u + 0.0015 * Math.sin(w * 0.9 + sd) * u + 0.004 * L.wiped, WIPE_AT.z - 0.03 * L.aside);
    h.rotation.set(deg(55) * u, deg(6) * Math.sin(w * 0.45 + sd) * u, deg(4) * Math.sin(w * 0.6 + 2 * sd) * u - deg(20) * L.wiped);
    h.scale.setScalar((1 - 0.3 * L.aside) * (1 - 0.6 * L.wiped)); });
  sweepBar.position.set(WIPE_AT.x - 0.045 + 0.095 * S.sweep, 0.014, WIPE_AT.z);
  sweepMat.opacity = 0.9 * bump2(S.sweep, 0, 1);
  if (!parts.cabinet) return;
  // toilet
  toiletRise.position.z = THREE.MathUtils.lerp(-0.75, 0, S.rise);
  toiletRise.rotation.set(deg(1.8) * S.riseTilt, deg(-1.2) * S.riseTilt, 0);
  parts.lidHinge.rotation.x = deg(-70) * (1 - S.lid);                 // closed (flat over the seat) -> open (modelled pose)
  parts.blades.rotation.x += S.fanSpin * 0.35;
  parts.cabinet.material.opacity = S.cabinet; parts.cabinet.material.depthWrite = S.cabinet > 0.95;
  parts.internals.visible = S.internals > 0.01;
  toiletRise.visible = S.sceneFade > 0.01;
  toiletRise.traverse(o => { if (o.isMesh && o !== parts.cabinet) { o.material.transparent = S.sceneFade < 1; o.material.opacity = S.sceneFade; } });
  if (S.sceneFade < 1) parts.cabinet.material.opacity = S.cabinet * S.sceneFade;
  // loop
  parts.loop.forEach((p, i) => { if (!p) return; const v = S.loopParts[i] * S.sceneFade; p.visible = v > 0.01; p.material.opacity = v;
    const isSt = i % 2 === 1, pulse = isSt ? S.pulse[(i - 1) / 2] : 0;
    if (isSt) p.scale.setScalar((0.4 + 0.6 * easeOut(S.loopParts[i])) * (1 + 0.35 * pulse));
    p.material.emissiveIntensity = 1.6 * pulse; });
  // drop + trail
  const d = S.drop, drop = parts.drop;
  drop.visible = d.visible;
  if (d.visible) {
    drop.position.copy(d.pos); drop.scale.setScalar(3.0 * (1 + d.wob)); drop.rotation.z = deg(-90) + Math.atan2(d.pos.y - RING.cy, d.pos.x - RING.cx);
    _c.copy(YELLOW).lerp(PALE, Math.min(1, d.color * 2)).lerp(CLEAR, Math.max(0, d.color * 2 - 1)); drop.material.color.copy(_c);
    drop.material.opacity = 1 - 0.35 * Math.max(0, d.color * 2 - 1);
    trailHist.unshift(d.pos.clone()); if (trailHist.length > TRAIL_N * 3) trailHist.length = TRAIL_N * 3;
  } else trailHist.length = 0;
  trail.forEach((m, i) => { const p = trailHist[i * 3]; m.visible = !!p && d.visible; if (p) { m.position.copy(p); m.scale.setScalar(1 - i / TRAIL_N); m.material.opacity = 0.7 * (1 - i / TRAIL_N); } });
  // side drops fly in from outside the ring to the drop's path
  S.side.forEach((s, i) => { const m = parts[i ? 'side_breath' : 'side_sweat']; m.visible = s.on;
    if (s.on) { const end = ringPt(s.ang), start = end.clone().sub(new THREE.Vector3(RING.cx, RING.cy, end.z)).multiplyScalar(1.7).add(new THREE.Vector3(RING.cx, RING.cy, 0.25));
      m.position.lerpVectors(start, end, s.u); m.scale.setScalar(2.4 * (1 - 0.6 * k(s.u, 0.85, 1))); m.material.opacity = 1 - k(s.u, 0.9, 1); } });
  // fleck peels away outward from station 5
  parts.fleck.visible = S.fleck > 0 && S.fleck < 1;
  if (parts.fleck.visible) { const st = STATIONS[4]; parts.fleck.position.set(st.x + 0.35 * S.fleck, st.y + 0.18 * S.fleck, st.z + 0.25 * S.fleck); parts.fleck.scale.setScalar(2.5); parts.fleck.rotation.set(S.fleck * 5, S.fleck * 3, 0); parts.fleck.material.opacity = 1 - k(S.fleck, 0.7, 1); }
  // pouch: hangs at station 5, fills, then floats up toward the reader and grows
  const pouch = parts.pouch, st5 = STATIONS[4];
  pouch.visible = S.loopParts[9] > 0.5 || S.pouchFly > 0;
  const fly = S.pouchFly;
  pouch.position.set(st5.x + 0.22 * fly, st5.y - 0.24 - 0.62 * fly, st5.z + 0.16 + 0.55 * fly);
  pouch.scale.setScalar(1.5 * (1 + 0.9 * fly));
  pouch.rotation.set(deg(25) * fly + deg(3) * Math.sin(t / 1300) * fly, deg(10) * Math.sin(t / 1700) * fly, 0);
  parts.pouch_water.scale.y = Math.max(0.02, S.fill);
  // water ball + cloth drift in beside the pouch and wobble
  const bg = parts.ballGroup; bg.visible = S.ball > 0.01;
  bg.position.set(-0.75 + 0.42 * S.ball, 0.3 + 0.02 * Math.sin(t / 1500), 0.35 + 0.4 * S.ball); bg.scale.setScalar(1.9 * S.ball);
  bg.rotation.set(deg(25), deg(18) * (1 - S.ball), 0);
  const wq = S.ballWob * (t >= 86000 ? 1 : 0), ph = t / 1000 * Math.PI * 2 * 2.3;
  parts.waterball.scale.set(1 + 0.09 * wq * Math.sin(ph), 1 - 0.07 * wq * Math.sin(ph + 1.1), 1 + 0.06 * wq * Math.sin(ph + 2.0));
}

// ---------- hairline labels ----------
const LABELS = [
  { id: 'uwms', text: 'UWMS · 2020', at: [-0.12, 0.42, 0.36], off: [-58, -40], kind: 'L', i: 0 },
  { id: 'fan', text: 'FAN', at: [0.21, 0.14, 0.19], off: [56, 30], kind: 'L', i: 1, tip: 'Air, not water, pulls everything away.' },
  { id: 'funnel', text: 'FUNNEL', at: [0.18, 0.66, 0.38], off: [54, -38], kind: 'L', i: 2 },
  { id: 'hose', text: 'HOSE', at: [0.27, 0.33, 0.41], off: [60, 10], kind: 'L', i: 3 },
  { id: 's1', text: '1 CAUGHT', st: 0, off: [46, -20], kind: 'S', i: 0 },
  { id: 's2', text: '2 BOILED', st: 1, off: [46, 24], kind: 'S', i: 1, tip: 'Urine is boiled at low pressure; the steam is caught and cooled back into water.' },
  { id: 's3', text: '3 FILTERED', st: 2, off: [-52, 24], kind: 'S', i: 2, tip: 'Then it joins the sweat and breath water, and is filtered and cleaned.' },
  { id: 's4', text: '4 CLEANED', st: 3, off: [-52, -20], kind: 'S', i: 3, tip: 'Then it joins the sweat and breath water, and is filtered and cleaned.' },
  { id: 's5', text: '5 YOUR POUCH', st: 4, off: [30, -46], kind: 'S', i: 4 },
  { id: 'sweat', text: 'SWEAT', side: 0, off: [-40, -34], kind: 'D' },
  { id: 'breath', text: 'BREATH', side: 1, off: [-44, 30], kind: 'D' },
  { id: 'lost', text: '2 % LOST', fleck: true, off: [40, -30], kind: 'F' },
];
const FACTS = '65 % SMALLER · 40 % LIGHTER · ABOUT $23 MILLION';
const _v = new THREE.Vector3();
let labelEls = null;
function buildLabels() {
  const root = document.getElementById('labels'), svg = document.getElementById('hair');
  labelEls = LABELS.map(l => {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); line.setAttribute('class', 'hl'); svg.appendChild(line);
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); dot.setAttribute('r', '2.5'); dot.setAttribute('class', 'hd'); svg.appendChild(dot);
    const div = document.createElement('div'); div.className = 'lab' + (l.tip ? ' tap' : '') + (l.kind === 'F' ? ' big' : ''); div.textContent = l.text; root.appendChild(div);
    if (l.tip) div.addEventListener('click', () => showTip(l.tip));
    return { l, line, dot, div, state: { shown: false } };
  });
}
let tipUntil = 0;
function showTip(txt) { setText('tip', txt); tipUntil = clockMs() + 4500; }
function labelAnchor(l, S) {
  if (l.st !== undefined) return STATIONS[l.st];
  if (l.side !== undefined) return parts[l.side ? 'side_breath' : 'side_sweat'] ? parts[l.side ? 'side_breath' : 'side_sweat'].position : null;
  if (l.fleck) return parts.fleck ? parts.fleck.position : null;
  return _tmpA.set(l.at[0], l.at[1], l.at[2] + toiletRise.position.z);
}
const _tmpA = new THREE.Vector3();
function labelState(l, S) {
  if (l.kind === 'L') return S.labels[l.i];
  if (l.kind === 'S') { const v = S.stationLabels[l.i], f = S.sceneFade; return { line: v.line * f, text: v.text * f }; }
  if (l.kind === 'D') { const v = S.side[l.side].lab; return { line: v, text: v }; }
  return { line: S.fleckLab, text: S.fleckLab };
}
function updateLabels(S, hidden) {
  if (!labelEls) return;
  const rect = r3.renderer.domElement.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
  for (const e of labelEls) {
    const b = labelState(e.l, S), a = labelAnchor(e.l, S);
    let ok = !hidden && a && b.line > 0.001;
    if (ok) { _v.copy(a); wall.localToWorld(_v); _v.project(r3.camera); ok = _v.z < 1; }
    const ax = rect.left + (_v.x + 1) / 2 * rect.width, ay = rect.top + (1 - _v.y) / 2 * rect.height;
    const bw = e.div.offsetWidth, bh = e.div.offsetHeight;
    const ly = Math.min(H - 70 - bh / 2, Math.max(60 + bh / 2, ay + e.l.off[1]));
    let left = e.l.off[0] < 0 ? ax + e.l.off[0] - bw : ax + e.l.off[0];
    left = Math.min(W - 8 - bw, Math.max(8, left));
    const lx = e.l.off[0] < 0 ? left + bw : left;
    const ex = ax + (lx - ax) * b.line, ey = ay + (ly - ay) * b.line;
    e.line.setAttribute('x1', ax); e.line.setAttribute('y1', ay); e.line.setAttribute('x2', ex); e.line.setAttribute('y2', ey);
    e.dot.setAttribute('cx', ax); e.dot.setAttribute('cy', ay);
    e.line.style.opacity = e.dot.style.opacity = ok ? 1 : 0;
    e.div.style.opacity = ok ? b.text : 0; e.div.style.pointerEvents = ok && b.text > 0.5 && e.l.tip ? 'auto' : 'none';
    e.div.style.transform = `translate(${left}px, ${ly - bh / 2}px)`;
    e.state = { shown: ok && b.text > 0.5, x: Math.round(left), y: Math.round(ly - bh / 2), w: bw, h: bh };
  }
}
// off-screen arrow pointing at the drop
function updateArrow(S, hidden) {
  const el = $('arrow'); const d = S.drop;
  if (hidden || !d.visible || !parts.drop) { el.style.opacity = 0; return; }
  _v.copy(parts.drop.position); wall.localToWorld(_v); _v.project(r3.camera);
  const W = window.innerWidth, H = window.innerHeight; let x = (_v.x + 1) / 2 * W, y = (1 - _v.y) / 2 * H;
  const inside = _v.z < 1 && x > 24 && x < W - 24 && y > 80 && y < H - 80;
  if (inside) { el.style.opacity = 0; return; }
  if (_v.z >= 1) { x = W - x; y = H - y; }
  const cx = W / 2, cy = H / 2, ang = Math.atan2(y - cy, x - cx);
  const px = Math.min(W - 24, Math.max(24, x)), py = Math.min(H - 80, Math.max(80, y));
  el.style.transform = `translate(${px}px, ${py}px) rotate(${ang}rad)`; el.style.opacity = 1;
}

// ---------- resize / clip ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h);
  if (!CAM) { const pull = Math.max(1, 0.75 / camera.aspect) ** 0.7; camera.position.copy(CAM0).sub(CAM_AT).multiplyScalar(pull).add(CAM_AT); camera.lookAt(CAM_AT); }
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();
const _n = new THREE.Vector3(), _p = new THREE.Vector3();
function updateClip() { worldRoot.updateMatrixWorld(true); _n.set(0, 1, 0).transformDirection(worldRoot.matrixWorld); worldRoot.getWorldPosition(_p); PAGE_CLIP[0].setFromNormalAndCoplanarPoint(_n, _p); }

// ---------- experience ----------
const $ = (id) => document.getElementById(id);
const AR_WANTED = !FAKE && QS.get('ar') !== '0';
const state = { phase: 'loading', flushAt: Infinity, ar: false, tracking: false, card: 0, answers: {} };
const audio = FAKE ? null : createAudio('./assets/ar02/audio/');
let r3 = { renderer, scene, camera };
const CAPS = VO.map(v => ({ a: v.cue * 1000, b: (v.cue + v.dur + 0.4) * 1000, text: v.text }));
const NOTES = [{ a: 300, b: 5000, text: '07:30 GMT · ORBIT 02', mono: true }, { a: 19500, b: 27000, text: FACTS, mono: true },
  { a: 82000, b: 87500, text: "Yesterday's coffee is tomorrow's coffee." }];
const textAt = (list, t) => { for (const c of list) if (t >= c.a && t < c.b) return c; return null; };
function setText(id, txt) { const el = $(id); if (!el) return; if (txt && el.textContent !== txt) el.textContent = txt; el.classList.toggle('on', !!txt); }  // keep the old text while it fades out
function status(msg) { setText('status', msg || ''); }
function clockMs() { if (FAKE) return window.__ar02.fakeT || 0; return audio.started ? audio.now() : 0; }
function beginTimeline() { if (state.phase === 'running') return; if (audio) audio.start(); state.phase = 'running'; state.flushAt = Infinity; state.card = 0; }
function doFlush(t) { if (state.flushAt !== Infinity) return; state.flushAt = Math.max(t, 45000); if (audio) audio.flush(state.flushAt); $('flush').hidden = true; }
let lastS = null;
function tick() {
  const t = clockMs();
  if (state.phase === 'running') {
    if (state.flushAt === Infinity) { $('flush').hidden = t < 45000; if (t >= (FAKE ? +(QS.get('flush') || 46000) : 55000)) doFlush(FAKE ? +(QS.get('flush') || 46000) : t); }
    const f = state.flushAt;
    $('follow').classList.toggle('on', f !== Infinity && t >= f && t < f + 8000);
    $('fieldnote').classList.toggle('on', !!(lastS && lastS.fieldnote));
    if (!state.card && t >= 82000) { state.card = 2; $('card').hidden = false; $('card-2').hidden = false; }
    if (t >= 98000 && !state.place) { state.place = true; preloadRoom(); }
    const c = textAt(CAPS, t); setText('caption', c ? c.text : '');
    const n = textAt(NOTES, t); setText('note', n ? n.text : ''); $('note').classList.toggle('mono', !!(n && n.mono));
    if (tipUntil && t > tipUntil) { setText('tip', ''); tipUntil = 0; }
  }
  const S = stateAt(t, state.flushAt === Infinity ? 1e12 : state.flushAt); lastS = S;
  $('counter').classList.toggle('on', S.counterOn > 0.5 && S.sceneFade > 0.5); setText('pct', S.pct + ' %');
  apply(S, t); updateClip(); r3.renderer.render(r3.scene, r3.camera);
  const hidden = state.ar && !state.tracking;
  updateLabels(S, hidden); updateArrow(S, hidden);
  window.__ar02.last = S; window.__ar02.t = t;
}
function loop() { tick(); requestAnimationFrame(loop); }

async function startAR() {
  const { MindARThree } = await import('mindar-image-three');
  const mindar = new MindARThree({ container: $('ar'), imageTargetSrc: './assets/ar02/wys_ar02_target_p17_11x9in_v001.mind',
    uiLoading: 'no', uiScanning: 'no', uiError: 'no', filterMinCF: 0.0001, filterBeta: 0.001 });
  const R = mindar.renderer;
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.localClippingEnabled = true;
  mindar.scene.add(lights);
  const anchor = mindar.addAnchor(0);
  worldRoot.rotation.set(Math.PI / 2, 0, 0); worldRoot.scale.setScalar(1 / PAGE_W); page.visible = false;
  anchor.group.add(worldRoot);
  anchor.onTargetFound = () => { state.tracking = true; status(''); if (state.phase !== 'running' && !state.card) beginTimeline(); };
  anchor.onTargetLost = () => { state.tracking = false; status('Point the camera at page 17'); };
  status('Point the camera at page 17');
  await mindar.start(); arCam = mindar;
  renderer.domElement.style.display = 'none';
  mindar.scene.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture;
  r3 = { renderer: R, scene: mindar.scene, camera: mindar.camera }; state.ar = true;
}
async function onStart() {
  $('start').hidden = true; await audio.unlock(); audio.ui();
  if (AR_WANTED) {
    try { await startAR(); return; }
    catch (e) { console.warn('AR unavailable, playing on screen', e); state.arError = String(e); status('No camera available, so the toilet plays on screen.'); setTimeout(() => status(''), 4000); }
  }
  beginTimeline();
}
function answer(q, a) {
  state.answers[q] = a; if (audio) audio.ui();
  try { localStorage.setItem('wys.ar2.couldyou' + q, JSON.stringify({ answer: a, at: new Date().toISOString() })); } catch (e) {}
  // the book has one COULD YOU? per chapter, so #2 goes straight to the mission log (the old #3 shower card was dropped)
  $('card-2').hidden = true; $('card-done').hidden = false; $('place-wrap').hidden = true; state.card = 4;
}
// PLACE IN ROOM / MAKE IT BIG: the toilet at 1:1 on the floor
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
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/ar02/wys_ar02_uwms_v002.glb');
  if (!IS_IOS && !mv.loaded) await new Promise(r => mv.addEventListener('load', r, { once: true }));
  state.roomOpen = true;
  if (mv.canActivateAR) { $('room-hint').textContent = 'Point at the floor. The toilet is life size: about 90 cm tall with the lid up.'; await new Promise(r => setTimeout(r, 300)); mv.activateAR(); }
  else $('room-hint').textContent = 'MAKE IT BIG · drag to turn the toilet. AR room placement needs a phone with AR.';
}
function closeRoom() { $('room').hidden = true; state.roomOpen = false; resumeCamera(); if (skipped) { skipped = false; $('start').hidden = false; } }
function restart() {
  if (audio) audio.stop();
  $('card').hidden = true; for (const id of ['card-2', 'card-done']) $(id).hidden = id !== 'card-2';
  state.phase = 'idle'; state.flushAt = Infinity; state.card = 0; state.place = false; $('flush').hidden = true; closeRoom();
  if (!state.ar || state.tracking) beginTimeline(); else status('Point the camera at page 17');
}

window.__ar02 = { ready: false, fake: FAKE, state, stateAt, fakeT: 0, last: null, t: 0, programs: () => renderer.info.programs.length, tris: () => renderer.info.render.triangles, calls: () => renderer.info.render.calls,
  start: () => onStart(), flush: () => doFlush(clockMs()), tick: () => tick(), parts: () => parts,
  labels: () => labelEls ? labelEls.map(e => ({ id: e.l.id, ...e.state })) : [], audio: () => audio && audio.durations() };
$('start-btn').addEventListener('click', onStart);
$('flush').addEventListener('click', () => doFlush(clockMs()));
$('place').addEventListener('click', placeInRoom); $('place2').addEventListener('click', placeInRoom); $('room-close').addEventListener('click', closeRoom);
for (const b of document.querySelectorAll('#card button[data-q]')) b.addEventListener('click', () => answer(+b.dataset.q, b.dataset.a));
$('restart').addEventListener('click', restart);
$('exit').addEventListener('click', () => { if (audio) audio.stop(); $('card').hidden = true; status('Back to the page. Orbit 03 is at 09:00.'); });
buildLabels();

Promise.all([modelsLoaded, lettersLoaded, audio ? audio.loaded : null]).then(([mi, li]) => {
  renderer.compile(scene, camera);
  for (const t of [3000, 16000, 30000, 50000, 70000, 80000, 92000]) { apply(stateAt(t, 46000), t); updateClip(); renderer.render(scene, camera); }
  trailHist.length = 0; apply(stateAt(0), 0);
  window.__ar02.info = { ...mi, ...li, programsAfterPrewarm: renderer.info.programs.length };
  window.__ar02.ready = true;
  if (FAKE) { $('start').hidden = true; state.phase = 'running'; }
  else { state.phase = 'idle'; $('start-btn').disabled = false; $('start-btn').textContent = 'TAP TO START'; }
  if (!FAKE) requestAnimationFrame(loop); else tick();
}).catch((e) => { window.__ar02 && (window.__ar02.error = String(e)); console.error(e); const b = $('start-btn'); if (b) b.textContent = 'Could not load: ' + e.message; });

// ---------- SKIP TO 3D MODEL: skip the lesson -> the 3D model -> PLACE IN ROOM -> photo with the phone's own AR camera ----------
let skipped = false;
async function skipTo3D() {
  skipped = true; $('start').hidden = true;
  const mv = $('room-mv'); $('room').hidden = false; state.roomOpen = true;
  $('room-place').hidden = true; $('room-hint').textContent = 'Loading the 3D model…';
  await preloadRoom();
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/ar02/wys_ar02_uwms_v002.glb');
  try { await mv.updateComplete; } catch (e) {}
  const canAR = !!mv.canActivateAR;
  $('room-place').hidden = !canAR;
  $('room-hint').textContent = !canAR ? 'Drag to turn it. Room placement needs a phone with AR.'
    : IS_IOS ? 'Drag to turn it. Tap PLACE IN ROOM, then the white shutter button takes a photo with it.'
    : 'Drag to turn it. Tap PLACE IN ROOM, then take a screenshot for a photo with it.';
}
$('skip-btn').addEventListener('click', skipTo3D);
$('room-place').addEventListener('click', () => { pauseCamera(); $('room-mv').activateAR(); });
