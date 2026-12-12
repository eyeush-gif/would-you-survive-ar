// AR6 STARE · "Ninety minutes, in ninety seconds" (~110 s) · built on the AR5 engine (pure timeline, script clock, HTML hairline
// labels, MindAR on page 41, model-viewer PLACE IN ROOM as in AR4). Script: 03_SCRIPTS/AR06_STARE_Ninety_Minutes.md.
// Approved assets (2026-12-08): Cupola v001 (Forma, 7 hinged shutters) drawn as a SCREEN-LOCKED overlay (2nd scene + camera rendered
// over the main one); Earth globe v001 built in code (src/ar06_earth.js, NASA maps, 2k); STARE letters v001 (teal).
// Scene units: metres. The printed page p.33 lies flat on y = 0 (300 x 240 mm), top of the page toward -Z, reader at +Z.
// ORBIT (real geometry, 1 s = 1 min, 90-min period): inclination 51.6 deg, ascending node at lon 4 E, node-minute n = om - 47
// (om = orbit time shown on the counter). Argument of latitude u = 4n deg; Earth turns 0.2507 deg/min. The 9 place labels sit on
// the real ground track (2026-12-09: INDIAN OCEAN -> CASPIAN SEA by MCQ; CITY LIGHTS = Tbilisi, LAKE = Uvs Nuur, both on the track).
// Sun in the orbit plane, night centred on u = 0: sunset at om 29.5 (t ~47.5 s), sunrise at om 64.5 (t ~82.5 s).
// Clock: the script clock t runs straight through; the ORBIT clock om pauses while STOP is held (55-90 s). With no STOP at all
// the orbit stops itself at the lake for 3.5 s. From 1:30 (or the end of the lake stop) om eases to 90:00 in 2 s.
// ?ar=0 on-screen without camera · ?fake=1 test clock (window.__ar06.fakeT = real ms, no audio)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createEarth, latLon, TEAL } from './ar06_earth.js';
import { createAudio, VO } from './ar06_audio.js';

// ---------- constants ----------
const PAGE_W = 0.30, PAGE_D = 0.24;
const R_E = 0.125;                                      // globe 25 cm across
const GLOBE_Y = 0.20;                                   // centre height above the page once risen
const ORB_R = R_E * 1.075;
const INC = THREE.MathUtils.degToRad(51.6), NODE_LON = 4, SPIN = 0.2507, N0 = -47, NIGHT_HALF = 70;
const LET_X = [-0.04, -0.0208, -0.0008, 0.0205, 0.04], LET_N = ['L_S', 'L_T', 'L_A', 'L_R', 'L_E'];
const T_ORBIT = 18000, T_STOP_A = 55000, T_STOP_B = 90000, T_TALLY = 102000, T_RETURN = 102000, T_CLOSE = 104000, T_CARD = 106000;
const OM_SUNSET = 29.5, OM_SUNRISE = 64.5;
const QS = new URLSearchParams(location.search);
const FAKE = QS.get('fake') === '1';
const deg = THREE.MathUtils.degToRad;

// ---------- math helpers ----------
const clamp01 = x => Math.min(1, Math.max(0, x));
const k = (t, a, b) => clamp01((t - a) / (b - a));
const easeInOut = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const easeOut = x => 1 - Math.pow(1 - x, 3);
const bump2 = (t, a, b) => (t <= a || t >= b) ? 0 : Math.pow(Math.sin(Math.PI * (t - a) / (b - a)), 2);
const wrap180 = a => ((a + 540) % 360) - 180;

// ---------- orbit geometry (pure) ----------
// inertial (Earth's tilt frame, before the spin) longitude of the station at argument of latitude u
function issLatLon(uDeg) {
  const u = deg(uDeg); const lat = Math.asin(Math.sin(INC) * Math.sin(u)) * 180 / Math.PI;
  const lon = NODE_LON + Math.atan2(Math.cos(INC) * Math.sin(u), Math.cos(u)) * 180 / Math.PI; return [lat, lon];
}
const nOf = om => om + N0;
const uOf = om => 4 * nOf(om);
/** ground point under the station (Earth-fixed) at node-minute n */
export function subpoint(n) { const [lat, lon] = issLatLon(4 * n); return [lat, wrap180(lon - SPIN * n)]; }
const angDist = (a, b) => { const r = Math.PI / 180; return Math.acos(Math.min(1, Math.sin(a[0] * r) * Math.sin(b[0] * r) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.cos((a[1] - b[1]) * r))) / r; };
const inShadow = om => Math.abs(wrap180(uOf(om))) < NIGHT_HALF;

// the 9 places: real coordinates; n = where the track passes closest (computed below)
const PLACES = [
  { text: 'PACIFIC OCEAN', ll: [-26, -144] },
  { text: 'ANDES', ll: [-50.5, -73.2] },
  { text: 'ATLANTIC, AT NIGHT', ll: [-22, -13] },
  { text: 'SAHARA', ll: [26, 24.6] },
  { text: 'NILE DELTA', ll: [30.8, 31] },
  { text: 'CITY LIGHTS', ll: [41.7, 44.8] },          // Tbilisi
  { text: 'CASPIAN SEA', ll: [44.5, 51.0] },
  { text: 'A STORM', ll: [48.5, 64] },
  { text: "A LAKE YOU CAN'T NAME", ll: [50.3, 92.7] }, // Uvs Nuur, Mongolia
];
for (const p of PLACES) { let best = 1e9; for (let n = N0; n <= N0 + 90; n += 0.05) { const d = angDist(subpoint(n), p.ll); if (d < best) { best = d; p.n = n; p.miss = d; } } p.om = p.n - N0; }
const LAKE = PLACES[PLACES.length - 1];
function placeNear(om, window = Infinity) {
  const n = nOf(om); let best = null, bd = window;
  for (const p of PLACES) { const d = Math.abs(p.n - n); if (d < bd) { bd = d; best = p; } } return best;
}

// ---------- pure timeline ----------
export function stateAt(t) {
  const S = {};
  // 0:00-0:01.2 Cupola slides in from the screen edges (shutters closed), 0:01.5-0:03.5 shutters open: the page through the glass
  S.frameIn = easeOut(k(t, 0, 1200));
  S.shutter = easeInOut(k(t, 1500, 3500)) * (1 - easeInOut(k(t, T_CLOSE, T_CLOSE + 2000)));
  // 0:15-0:18 the frame opens outward and dissolves; the globe rises 20 cm off the page
  S.frameOut = easeInOut(k(t, 15000, 18000));
  S.frameBack = easeOut(k(t, T_RETURN, T_RETURN + 1200));                  // 1:42 it closes back in around the globe
  S.frame = t < T_RETURN ? 1 - S.frameOut : S.frameBack;
  S.frameZoom = t < T_RETURN ? 1 + 1.6 * (1 - S.frameIn) + 2.2 * S.frameOut : 1 + 1.6 * (1 - S.frameBack);
  S.letters = easeOut(k(t, 400, 2200)) * (1 - easeInOut(k(t, 13500, 15500)));
  S.globe = easeInOut(k(t, 15000, 18000));
  S.orbitVis = easeOut(k(t, 17000, 19000));
  S.counter = t >= 17500 && t < T_CARD + 99999;
  S.stopOn = t >= T_STOP_A && t < T_STOP_B;
  S.tally = t >= T_TALLY;
  S.place = t >= 20000;
  S.card = t >= T_CARD;
  S.fieldnote = t >= 57500 && t < 67000 ? 'orbit' : t >= 70000 && t < 80000 ? 'cupola' : '';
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
const CAM0 = new THREE.Vector3(0.0, 0.36, 0.60);
const CAM = QS.get('cam');
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const lights = new THREE.Group(); scene.add(lights);
lights.add(new THREE.HemisphereLight('#eefcff', '#031010', 0.8));
const keyL = new THREE.DirectionalLight('#ffffff', 1.4); keyL.position.set(-0.4, 0.8, 0.5); lights.add(keyL);

const pageTex = new THREE.TextureLoader().load('./assets/ar06/wys_ar06_page_p33_v001.png');
pageTex.colorSpace = THREE.SRGBColorSpace; pageTex.anisotropy = 4;
const page = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W, PAGE_D), new THREE.MeshBasicMaterial({ map: pageTex, toneMapped: false }));
page.rotation.x = -Math.PI / 2;
const worldRoot = new THREE.Group(); worldRoot.add(page); scene.add(worldRoot);
const sprite = (stops, size) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => r.addColorStop(o, col)); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size); return s; };
// teal glow on the page under the rising globe
const pageGlow = sprite([[0, 'rgba(0,166,166,0.45)'], [0.4, 'rgba(0,140,140,0.16)'], [1, 'rgba(0,100,100,0)']], 0.34); pageGlow.position.set(0, 0.004, 0); worldRoot.add(pageGlow);

// ---------- the globe + orbit ----------
const holder = new THREE.Group(); worldRoot.add(holder);           // rise / focus zoom / pinch
let E = null; const parts = {};
const tl = new THREE.TextureLoader(), loadTex = f => new Promise((res, rej) => tl.load('./assets/ar06/' + f, res, undefined, rej));
const _ll = new THREE.Vector3();
function issLocal(om, out, r = ORB_R) { const [lat, lon] = issLatLon(uOf(om)); return out.copy(latLon(lat, lon, r)); }
// follow: the whole globe system turns so the station stays toward the reader (+Z), a little to the right; a pure table over om
const FOLLOW = []; const FOLLOW_AZ = 0.32;
function buildFollow(tilt) {
  const q = tilt.quaternion; let prev = null, off = 0;
  for (let i = 0; i <= 900; i++) { const v = issLocal(i / 10, _ll, 1).applyQuaternion(q); let a = Math.atan2(v.x, v.z);
    if (prev !== null) { while (a + off - prev > Math.PI) off -= 2 * Math.PI; while (a + off - prev < -Math.PI) off += 2 * Math.PI; }
    prev = a + off; FOLLOW.push(prev); }
}
const followYaw = om => { const x = Math.min(900, Math.max(0, om * 10)), i = Math.floor(x), f = x - i; const a = FOLLOW[i], b = FOLLOW[Math.min(900, i + 1)]; return FOLLOW_AZ - (a + (b - a) * f); };

const globeLoaded = Promise.all(['T_earth_day_2048.jpg', 'T_earth_night_2048.jpg', 'T_earth_clouds_1024.jpg'].map(loadTex)).then(([day, night, clouds]) => {
  E = createEarth({ day, night, clouds }, { radius: R_E, segs: 96 }); holder.add(E.group);
  buildFollow(E.tilt); parts.E = E;
  // orbit line: the real 51.6 deg circle, fixed in the tilt frame (the Earth spins inside it)
  const pts = []; for (let u = 0; u < 360; u += 2) { const [lat, lon] = issLatLon(u); pts.push(latLon(lat, lon, ORB_R)); }
  const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 360, 0.0009, 5, true),
    new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.9, toneMapped: false }));
  tube.name = 'orbit'; E.tilt.add(tube); parts.orbit = tube;
  // the station: a white core + teal-white glow (dims in Earth's shadow)
  const iss = new THREE.Group(); iss.name = 'iss'; E.tilt.add(iss); parts.iss = iss;
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.0026, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, toneMapped: false })); iss.add(core); parts.issCore = core;
  const halo = sprite([[0, 'rgba(255,255,255,0.95)'], [0.18, 'rgba(120,255,240,0.55)'], [0.5, 'rgba(0,166,166,0.18)'], [1, 'rgba(0,120,120,0)']], 0.032); iss.add(halo); parts.issHalo = halo;
  // sunrise / sunset: a thin bright arc along the Earth's edge on the station's side, plus a star at the limb
  const arcLen = 1.9; const arc = new THREE.Mesh(new THREE.TorusGeometry(R_E * 1.03, 0.0011, 6, 96, arcLen),
    new THREE.MeshBasicMaterial({ color: '#ffd58a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  arc.userData.len = arcLen; const arcHolder = new THREE.Group(); arcHolder.add(arc); holder.add(arcHolder); parts.arc = arc; parts.arcHolder = arcHolder;
  const star = sprite([[0, 'rgba(255,250,230,1)'], [0.15, 'rgba(255,215,140,0.6)'], [0.45, 'rgba(255,170,80,0.15)'], [1, 'rgba(255,140,60,0)']], 0.06); holder.add(star); parts.star = star;
  return { globe: true, orbitPts: pts.length, places: PLACES.map(p => ({ text: p.text, om: +p.om.toFixed(1), missDeg: +p.miss.toFixed(2) })) };
});

// ---------- the Cupola: a screen-locked overlay ----------
const ov = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(88, 1, 0.02, 20), root: new THREE.Group(), shutters: [], mats: [], letters: [] };
ov.cam.position.set(0, 0, 1.0); ov.cam.lookAt(0, 0, -1); ov.scene.add(ov.root);
ov.scene.add(new THREE.HemisphereLight('#cfe9ff', '#06100f', 0.9));
const ovKey = new THREE.DirectionalLight('#ffffff', 1.6); ovKey.position.set(1.5, 2.5, 3); ov.scene.add(ovKey);
ov.scene.environment = scene.environment;
const gl = new GLTFLoader();
const cupolaLoaded = Promise.all([gl.loadAsync('./assets/ar06/wys_ar06_cupola_v001.glb'), gl.loadAsync('./assets/ar06/wys_ar06_stare_letters_v001.glb')]).then(([c, l]) => {
  const cu = c.scene; ov.root.add(cu); cu.updateMatrixWorld(true);
  cu.traverse(o => { if (/^shutter_\d$/.test(o.name)) { o.userData.q0 = o.quaternion.clone(); ov.shutters.push(o); } });
  const bb = new THREE.Box3().setFromObject(cu);
  // centre window = the shutter nearest the dome axis; its distance from the overlay camera sets the fit
  let best = 1e9; for (const s of ov.shutters) { const b = new THREE.Box3().setFromObject(s), cc = b.getCenter(new THREE.Vector3()); const d = Math.hypot(cc.x, cc.y); if (d < best) { best = d; ov.centre = cc; ov.centreName = s.name; } }
  ov.centreDist = ov.cam.position.z - ov.centre.z;
  // dark surround outside the dome's silhouette, at the base, so the screen edges read as the module wall
  const rIn = Math.max(-bb.min.x, bb.max.x, -bb.min.y, bb.max.y) * 0.985;
  const ring = new THREE.Mesh(new THREE.RingGeometry(rIn, 40, 128), new THREE.MeshBasicMaterial({ color: '#040909' }));
  ring.position.z = bb.max.z; ov.root.add(ring);
  ov.root.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; ov.mats.push(o.material); } });
  // STARE letters (teal), floating in front of the top pane
  const lg = new THREE.Group(); ov.scene.add(lg); ov.letG = lg;
  l.scene.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.color = TEAL.clone(); o.material.emissive = TEAL.clone(); o.material.emissiveIntensity = 0.55; } });
  LET_N.forEach((n, i) => { const o = l.scene.getObjectByName(n); if (!o) return; o.position.set(0, 0, 0); o.rotation.set(Math.PI / 2, 0, 0); const g = new THREE.Group(); g.position.x = LET_X[i]; g.add(o); lg.add(g); ov.letters.push(g); });
  fitOverlay();
  return { shutters: ov.shutters.map(s => s.name), centre: ov.centreName, centreDist: +ov.centreDist.toFixed(3), letters: ov.letters.length, ringIn: +rIn.toFixed(3), baseZ: +bb.max.z.toFixed(3) };
});
// fit: the round centre window spans ~55% of the screen's short side; the letters sit in the top pane
let ovFov = 88;
function fitOverlay() {
  const W = window.innerWidth, H = window.innerHeight, asp = W / Math.max(1, H); ov.cam.aspect = asp;
  if (ov.centreDist) { const tr = (0.40 / ov.centreDist) / 0.55; ovFov = 2 * Math.atan(asp < 1 ? tr / asp : tr) * 180 / Math.PI; }
  ov.cam.fov = ovFov; ov.cam.updateProjectionMatrix();
  if (ov.letG) {
    const D = 0.4, th = Math.tan(deg(ovFov / 2)), short = Math.min(W, H);
    const winFrac = 0.55 * short / H;                                      // centre window radius in half-height units
    const yFrac = Math.min(0.86, Math.max(0.55, winFrac + 0.20));
    const pxPerM = (H / 2) / (D * th); const wantPx = Math.min(0.5 * short, 260);
    ov.letScale = wantPx / pxPerM / 0.095;
    ov.letG.position.set(0, yFrac * D * th, ov.cam.position.z - D); ov.letG.scale.setScalar(ov.letScale);
  }
}
const _qx = new THREE.Quaternion(), _X = new THREE.Vector3(1, 0, 0);
function applyOverlay(S, t) {
  ov.on = S.frame > 0.002;
  if (!ov.mats.length) return;
  for (const s of ov.shutters) { _qx.setFromAxisAngle(_X, S.shutter * 1.75); s.quaternion.copy(s.userData.q0).multiply(_qx); }
  for (const m of ov.mats) m.opacity = S.frame;
  ov.cam.zoom = S.frameZoom; ov.cam.updateProjectionMatrix();
  if (ov.letG) {
    ov.letG.visible = S.letters > 0.002;
    ov.letters.forEach((g, i) => { g.position.y = (0.003 * Math.sin(t / 900 + i * 1.1)) ; g.rotation.y = 0.12 * Math.sin(t / 2600 + i);
      g.children[0].traverse(o => { if (o.isMesh) o.material.opacity = S.letters; }); });
  }
}

// ---------- orbit clock (stateful: STOP/GO) ----------
const state = { phase: 'loading', ar: false, tracking: false, t: 0, lastR: 0, om: 0, paused: false, auto: false, autoUntil: 0, stops: 0,
  completing: false, Tc: 0, om0: 0, focus: 0, played: new Set(), sfx: new Set(), userScale: 1, roomOpen: false };
function advanceOrbit(t, dt) {
  if (t < T_ORBIT) { state.om = 0; return; }
  // the reader never pressed STOP: one stop at the lake
  if (!state.stops && !state.auto && !state.completing && state.om >= LAKE.om) { state.paused = true; state.auto = true; state.autoUntil = t + 3500; }
  if (state.auto && state.paused && t >= state.autoUntil) state.paused = false;
  if (t >= T_STOP_B && state.paused && !state.auto) { state.paused = false; if (audio) audio.dip(false); }
  if (!state.completing && t >= T_STOP_B && !state.paused) { state.completing = true; state.Tc = t; state.om0 = state.om; }
  if (state.completing) state.om = state.om0 + (90 - state.om0) * easeInOut(k(t, state.Tc, state.Tc + 2000));
  else if (!state.paused) state.om = Math.min(90, state.om + dt / 1000);
  state.focus = clamp01(state.focus + (state.paused ? 1 : -1) * dt / 800);
}
function toggleStop() {
  const t = state.t; if (state.phase !== 'running' || t < T_STOP_A || t >= T_STOP_B || state.completing || (state.ar && !state.tracking)) return false;
  if (state.auto && state.paused) return false;
  state.paused = !state.paused; if (state.paused) state.stops++;
  if (audio) { audio.ui(); audio.dip(state.paused); }
  return true;
}

// ---------- apply state -> scene ----------
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion();
let lastApplyT = 0;
function apply(S, t) {
  applyOverlay(S, t);
  pageGlow.material.opacity = 0.9 * S.globe * (1 - S.card * 0.5);
  if (!E) return;
  const om = state.om;
  // rise: from a small sphere at the page to 25 cm across, 20 cm up; STOP eases in toward the station; pinch resizes
  const rise = S.globe, f = easeInOut(state.focus);
  holder.position.set(0, 0.02 + (GLOBE_Y - 0.02) * rise, 0);
  holder.scale.setScalar(Math.max(0.0001, (0.3 + 0.7 * rise) * (1 + 0.28 * f) * state.userScale));
  E.setOpacity(rise);
  E.group.rotation.y = followYaw(om);
  E.spin.rotation.y = deg(SPIN * nOf(om));
  // sun: in the orbit plane, opposite the station's position at u = 0 (night centre)
  worldRoot.updateMatrixWorld(true);
  issLocal(-N0, _a, 1).negate().normalize();                 // om = 47 is u = 0, the night centre
  E.sunWorld.copy(_a).transformDirection(E.tilt.matrixWorld);
  E.update(Math.min(1000, Math.max(0, t - lastApplyT))); lastApplyT = t;
  // the station
  issLocal(om, parts.iss.position);
  const shade = inShadow(om) ? 1 : 0;
  parts.orbit.material.opacity = 0.85 * S.orbitVis; parts.orbit.visible = S.orbitVis > 0.002;
  parts.iss.visible = S.orbitVis > 0.002;
  parts.issCore.material.opacity = S.orbitVis * (shade ? 0.75 : 1);
  parts.issHalo.material.opacity = S.orbitVis * (shade ? 0.45 : 1) * (1 + 0.25 * Math.sin(t / 260));
  parts.issHalo.scale.setScalar(0.032 * (shade ? 0.75 : 1) * (1 + 0.3 * f));
  // sunrise / sunset flare on the station's side of the limb
  const fl = Math.max(bump2(om, OM_SUNSET - 0.4, OM_SUNSET + 3.2), bump2(om, OM_SUNRISE - 0.4, OM_SUNRISE + 3.2)) * S.orbitVis;
  parts.arc.visible = parts.star.visible = fl > 0.003;
  if (fl > 0.003) {
    const sunrise = Math.abs(om - OM_SUNRISE) < 5;
    parts.arc.material.color.set(sunrise ? '#ffe2a0' : '#ff9e5a'); parts.arc.material.opacity = fl;
    const cam = r3.camera; cam.updateMatrixWorld(); cam.getWorldPosition(_b); holder.worldToLocal(_b);                    // camera in holder space
    _m.lookAt(_c.set(0, 0, 0), _b, new THREE.Vector3(0, 1, 0)); _q.setFromRotationMatrix(_m); parts.arcHolder.quaternion.copy(_q);
    parts.iss.getWorldPosition(_a); holder.worldToLocal(_a); _a.applyQuaternion(_qi.copy(_q).invert());
    const phi = Math.atan2(_a.y, _a.x); parts.arc.rotation.z = phi - parts.arc.userData.len / 2;
    parts.star.position.set(Math.cos(phi), Math.sin(phi), 0).multiplyScalar(R_E * 1.04).applyQuaternion(_q);
    parts.star.material.opacity = fl; parts.star.scale.setScalar(0.06 * (0.5 + 0.5 * fl));
  }
  state.flare = fl; state.sunLabel = fl > 0.25 ? (Math.abs(om - OM_SUNRISE) < 5 ? 'SUNRISE' : 'SUNSET') : '';
}

// ---------- labels (HTML + SVG hairlines) ----------
const LABS = [
  { id: 'place', cls: '', dx: 34, dy: -52 },
  { id: 'sun', cls: 'sun', dx: -34, dy: 46 },
];
const svg = document.getElementById('hair');
for (const L of LABS) {
  L.d = document.createElement('div'); L.d.className = 'lab ' + L.cls; document.getElementById('labels').appendChild(L.d);
  L.line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); L.dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); L.dot.setAttribute('r', 6);
  svg.appendChild(L.line); svg.appendChild(L.dot); L.e = 0; L.state = {};
  if (L.cls) { L.line.style.stroke = '#ffd58a'; L.dot.style.stroke = '#ffd58a'; }
}
const _v = new THREE.Vector3();
function placeLabelText(S) {
  if (!E || S.orbitVis < 0.5 || S.card) return '';
  if (state.focus > 0.05 || state.paused) { const p = placeNear(state.om); return p ? p.text : ''; }
  const p = placeNear(state.om, 1.3); return p ? p.text : '';
}
function updateLabels(S, hidden, dt) {
  const cam = r3.camera, rect = r3.renderer.domElement.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
  const texts = { place: placeLabelText(S), sun: state.sunLabel || '' };
  if (E) { parts.iss.getWorldPosition(_v); _v.project(cam); }
  for (const L of LABS) {
    const txt = texts[L.id]; if (txt && L.d.textContent !== txt) L.d.textContent = txt;
    L.e = clamp01(L.e + (txt && !hidden ? 1 : -1) * dt / 300);
    const ok = !!E && _v.z < 1 && L.e > 0.01;
    const ax = rect.left + (_v.x + 1) / 2 * rect.width, ay = rect.top + (1 - _v.y) / 2 * rect.height;
    const bw = L.d.offsetWidth, bh = L.d.offsetHeight;
    let x = ax + L.dx - (L.dx < 0 ? bw : 0), y = ay + L.dy - bh / 2;
    x = Math.min(W - 4 - bw, Math.max(4, x)); y = Math.min(H - ($('fieldnote').classList.contains('on') ? 290 : 150) - bh, Math.max(140, y));
    const lx = L.dx < 0 ? x + bw : x, ly = y + bh / 2, e = L.e;
    L.line.setAttribute('x1', ax); L.line.setAttribute('y1', ay); L.line.setAttribute('x2', ax + (lx - ax) * e); L.line.setAttribute('y2', ay + (ly - ay) * e);
    L.dot.setAttribute('cx', ax); L.dot.setAttribute('cy', ay);
    L.line.style.opacity = ok ? 1 : 0; L.dot.style.opacity = ok && L.id === 'place' ? 1 : 0; L.d.style.opacity = ok ? clamp01(e * 1.5 - 0.5) : 0;
    L.d.style.transform = `translate(${x}px, ${y}px)`;
    L.state = { text: L.d.textContent, shown: ok && e > 0.6, x: Math.round(x), y: Math.round(y), w: bw, h: bh, ax: Math.round(ax), ay: Math.round(ay) };
  }
}

// ---------- resize / camera ----------
let pull = 1;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); pull = Math.max(1, 0.7 / camera.aspect);
  camera.updateProjectionMatrix(); fitOverlay();
}
window.addEventListener('resize', resize); resize();
const _cpos = new THREE.Vector3(), _cat = new THREE.Vector3();
function placeCamera(S) {
  if (state.ar) return;
  if (CAM === 'top') { camera.position.set(0, 0.8, 0.02); camera.lookAt(0, 0, -0.02); return; }
  _cat.set(0, (0.165 + 0.045 * Math.min(1, camera.aspect)) * S.globe, -0.01);
  _cpos.copy(CAM0).sub(_cat).multiplyScalar(pull).add(_cat); camera.position.copy(_cpos); camera.lookAt(_cat);
}

// ---------- experience ----------
const $ = (id) => document.getElementById(id);
const AR_WANTED = !FAKE && QS.get('ar') !== '0';
const FN = {
  orbit: ['FIELD NOTES · ORBIT', '90 min', 'The ISS circles Earth about every 90 minutes at roughly 28,000 km/h: about 16 sunrises and 16 sunsets a day.'],
  cupola: ['FIELD NOTES · THE CUPOLA', '80 cm', 'The Cupola has seven windows. The middle one is about 80 cm across, among the largest windows ever flown in space.'],
};
const NOTES = [
  { a: 300, b: 6000, text: '15:00 GMT · ORBIT 07', mono: true },
  { a: 6200, b: 14500, text: 'Everyone goes to the window.' },
  { a: 49500, b: 54800, text: 'It does not look like a map. Nothing up here looks like a map.' },
  { a: 55000, b: 59000, text: 'TAP STOP TO SEE WHAT IS BELOW', mono: true },
];
const audio = FAKE ? null : createAudio('./assets/ar06/audio/');
let r3 = { renderer, scene, camera };
const textAt = (list, t) => { for (const c of list) if (t >= c.a && t < c.b) return c; return null; };
function setText(id, txt) { const el = $(id); if (!el) return; if (txt && el.textContent !== txt) el.textContent = txt; el.classList.toggle('on', !!txt); }
function status(msg) { setText('status', msg || ''); }
function rawMs() { if (FAKE) return window.__ar06.fakeT || 0; return audio.started ? audio.now() : 0; }
const caps = VO.map(v => ({ a: v.cue * 1000, b: (v.cue + v.dur + 0.4) * 1000, text: v.text }));
const fmtOm = om => { const m = Math.floor(om + 1e-6), s = Math.min(59, Math.floor((om - m) * 60 + 1e-6)); return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`; };

function advance(r) {
  const dt = Math.min(1000, Math.max(0, r - state.lastR)); state.lastR = r;
  if (state.phase !== 'running') return 0;
  state.t += dt; advanceOrbit(state.t, dt); return dt;
}
function beginTimeline() { if (state.phase === 'running') return; if (audio) audio.start(); state.phase = 'running';
  Object.assign(state, { t: 0, lastR: rawMs(), om: 0, paused: false, auto: false, autoUntil: 0, stops: 0, completing: false, Tc: 0, om0: 0, focus: 0 });
  state.played.clear(); state.sfx.clear(); lastApplyT = 0; }

let lastRt = performance.now();
function tick() {
  const r = rawMs(); const dt = advance(r); const t = state.t;
  const S = stateAt(t);
  if (state.phase === 'running') {
    for (const v of VO) if (!state.played.has(v.id) && t >= v.cue * 1000) { state.played.add(v.id); if (audio && t < v.cue * 1000 + 1500) audio.cue(v.id, 0); }
    const once = (id, ok, fn) => { if (!state.sfx.has(id) && ok) { state.sfx.add(id); if (audio) fn(); } };
    once('shutters-open', t >= 1500, () => audio.cue('shutters', 0)); once('shutters', t >= 15000, () => audio.cue('shutters', 0)); once('shutters-close', t >= 104000, () => audio.cue('shutters', 0));
    once('sunset', state.om >= OM_SUNSET, () => audio.cue('sunset', 0)); once('sunrise', state.om >= OM_SUNRISE, () => audio.cue('sunrise', 0));
    setText('caption', (textAt(caps, t) || {}).text || '');
    const n = textAt(NOTES, t); setText('note', n ? n.text : ''); $('note').classList.toggle('mono', !!(n && n.mono));
    // counter: ORBIT TIME + speed, then the tally
    $('counter').classList.toggle('on', S.counter && !S.card);
    if (S.tally) { setText('c-k', 'TALLY'); $('c-t').innerHTML = `<span style="font-size:15px">SUNRISES ${state.om >= OM_SUNRISE ? 1 : 0} · SUNSETS ${state.om >= OM_SUNSET ? 1 : 0}</span>`; setText('c-s', 'ON YOUR DAY SO FAR: 7 OF 16'); }
    else { setText('c-k', state.paused ? 'ORBIT TIME · STOPPED' : 'ORBIT TIME'); const tt = `${fmtOm(state.om)} <small>/ 90:00</small>`; if ($('c-t').innerHTML !== tt) $('c-t').innerHTML = tt; setText('c-s', '28,000 km/h'); }
    const stopVis = S.stopOn && !state.completing && !(state.auto && state.paused) && !(state.ar && !state.tracking);
    $('stop-wrap').hidden = !stopVis; $('stop').textContent = state.paused ? 'GO' : 'STOP'; $('stop').classList.toggle('go', state.paused);
    $('place-wrap').hidden = !S.place || S.card || state.roomOpen;
    $('card').hidden = !S.card;
    if (t >= 40000) preloadRoom();
  }
  const fn = FN[S.fieldnote]; if (fn) { setText('fn-tag', fn[0]); setText('fn-fig', fn[1]); setText('fn-body', fn[2]); } $('fieldnote').classList.toggle('on', !!fn);
  apply(S, t); placeCamera(S);
  const R = r3.renderer;
  R.autoClear = true; R.render(r3.scene, r3.camera);
  if (ov.on) { R.autoClear = false; R.clearDepth(); R.render(ov.scene, ov.cam); R.autoClear = true; }
  const now = performance.now(); updateLabels(S, state.ar && !state.tracking, FAKE ? Math.max(dt, 16) : now - lastRt); lastRt = now;
  Object.assign(window.__ar06, { last: S, t, raw: r });
}
function loop() { tick(); requestAnimationFrame(loop); }

async function startAR() {
  const { MindARThree } = await import('mindar-image-three');
  const mindar = new MindARThree({ container: $('ar'), imageTargetSrc: './assets/ar06/wys_ar06_target_p41_11x9in_v001.mind',
    uiLoading: 'no', uiScanning: 'no', uiError: 'no', filterMinCF: 0.0001, filterBeta: 0.001 });
  const R = mindar.renderer;
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping;
  mindar.scene.add(lights);
  const anchor = mindar.addAnchor(0);
  worldRoot.rotation.set(Math.PI / 2, 0, 0); worldRoot.scale.setScalar(1 / PAGE_W); page.visible = false;
  anchor.group.add(worldRoot);
  anchor.onTargetFound = () => { state.tracking = true; status(''); if (state.phase !== 'running') beginTimeline(); };
  anchor.onTargetLost = () => { state.tracking = false; status('Point the camera at page 41'); };
  status('Point the camera at page 41');
  await mindar.start(); arCam = mindar;
  renderer.domElement.style.display = 'none';
  const env = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture;
  mindar.scene.environment = env; ov.scene.environment = env;
  r3 = { renderer: R, scene: mindar.scene, camera: mindar.camera }; state.ar = true;
}
async function onStart() {
  $('start').hidden = true; await audio.unlock(); audio.ui();
  if (AR_WANTED) {
    try { await startAR(); return; }
    catch (e) { console.warn('AR unavailable, playing on screen', e); state.arError = String(e); status('No camera available, so the orbit plays on screen.'); setTimeout(() => status(''), 4000); }
  }
  beginTimeline();
}
function restart() {
  if (audio) audio.stop();
  $('card').hidden = true; state.phase = 'idle'; closeRoom();
  if (!state.ar || state.tracking) beginTimeline(); else status('Point the camera at page 41');
}

// pinch to resize the globe (two fingers anywhere but the buttons)
const ptrs = new Map(); let pinch0 = null;
window.addEventListener('pointerdown', (e) => { if (e.target.closest && e.target.closest('button, model-viewer')) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: state.userScale }; } });
window.addEventListener('pointermove', (e) => { if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 2 && pinch0) { const [a, b] = [...ptrs.values()]; state.userScale = Math.min(2.5, Math.max(0.6, pinch0.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.max(20, pinch0.d))); } });
const endPtr = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = null; };
window.addEventListener('pointerup', endPtr); window.addEventListener('pointercancel', endPtr);

// PLACE IN ROOM: the Earth 1.2 m across, floating at eye height (bottom ~0.9 m up), with the teal orbit and the station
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
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/ar06/wys_ar06_room_v001.glb');
  try { await mv.updateComplete; } catch (e) {}
  if (mv.canActivateAR) { $('room-hint').textContent = 'Point at the floor. The Earth is 1.2 m across, at eye height.'; await new Promise(r => setTimeout(r, 300)); mv.activateAR(); }
  else $('room-hint').textContent = 'Drag to walk round the Earth. Room placement needs a phone with AR.';
}
function closeRoom() { $('room').hidden = true; state.roomOpen = false; resumeCamera(); if (skipped) { skipped = false; $('start').hidden = false; } }

window.__ar06 = { ready: false, fake: FAKE, state, stateAt, fakeT: 0, last: null, t: 0, programs: () => renderer.info.programs.length,
  tris: () => renderer.info.render.triangles, calls: () => renderer.info.render.calls, start: () => onStart(), tick: () => tick(), parts: () => parts, ov,
  labels: () => LABS.map(L => ({ id: L.id, ...L.state })), places: PLACES, subpoint, stop: toggleStop, om: () => state.om,
  issScreen: () => { if (!E) return null; parts.iss.getWorldPosition(_v); _v.project(r3.camera); const rc = r3.renderer.domElement.getBoundingClientRect(); return { x: rc.left + (_v.x + 1) / 2 * rc.width, y: rc.top + (1 - _v.y) / 2 * rc.height }; },
  missingAudio: () => audio ? audio.missing : null };
$('start-btn').addEventListener('click', onStart);
$('stop').addEventListener('click', toggleStop);
$('restart').addEventListener('click', restart);
$('exit').addEventListener('click', () => { if (audio) audio.stop(); $('card').hidden = true; state.phase = 'idle'; status('Back to the page. Orbit 08 is at 16:30.'); });
$('place').addEventListener('click', placeInRoom); $('place2').addEventListener('click', placeInRoom); $('room-close').addEventListener('click', closeRoom);

Promise.all([globeLoaded, cupolaLoaded, audio ? audio.loaded : null]).then(([gi, ci]) => {
  renderer.compile(scene, camera); renderer.compile(ov.scene, ov.cam);
  for (const t of [2500, 16500, 30000, 47500]) { state.om = Math.max(0, (t - T_ORBIT) / 1000); const S = stateAt(t); apply(S, t); applyOverlay(stateAt(2500), 2500); renderer.render(scene, camera); renderer.autoClear = false; renderer.render(ov.scene, ov.cam); renderer.autoClear = true; }
  state.om = 0; lastApplyT = 0; apply(stateAt(0), 0);
  window.__ar06.info = { ...gi, ...ci, programsAfterPrewarm: renderer.info.programs.length };
  window.__ar06.ready = true;
  if (FAKE) { $('start').hidden = true; beginTimeline(); }
  else { state.phase = 'idle'; $('start-btn').disabled = false; $('start-btn').textContent = 'TAP TO START'; }
  if (!FAKE) requestAnimationFrame(loop); else tick();
}).catch((e) => { window.__ar06 && (window.__ar06.error = String(e)); console.error(e); const b = $('start-btn'); if (b) b.textContent = 'Could not load: ' + e.message; });

// ---------- SKIP TO 3D MODEL: skip the lesson -> the 3D model -> PLACE IN ROOM -> photo with the phone's own AR camera ----------
let skipped = false;
async function skipTo3D() {
  skipped = true; $('start').hidden = true;
  const mv = $('room-mv'); $('room').hidden = false; state.roomOpen = true;
  $('room-place').hidden = true; $('room-hint').textContent = 'Loading the 3D model…';
  await preloadRoom();
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/ar06/wys_ar06_room_v001.glb');
  try { await mv.updateComplete; } catch (e) {}
  const canAR = !!mv.canActivateAR;
  $('room-place').hidden = !canAR;
  $('room-hint').textContent = !canAR ? 'Drag to turn it. Room placement needs a phone with AR.'
    : IS_IOS ? 'Drag to turn it. Tap PLACE IN ROOM, then the white shutter button takes a photo with it.'
    : 'Drag to turn it. Tap PLACE IN ROOM, then take a screenshot for a photo with it.';
}
$('skip-btn').addEventListener('click', skipTo3D);
$('room-place').addEventListener('click', () => { pauseCamera(); $('room-mv').activateAR(); });
