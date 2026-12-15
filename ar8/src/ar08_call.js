// AR8 CALL · "The link drops" (~85 s) · built on the AR7 engine (script clock, HTML hairline labels, MindAR on page 51).
// Script: 03_SCRIPTS/AR08_CALL_The_Link_Drops.md. Approved assets (2026-12-09): handset v001 (Forma) + code coiled cord, letter v001
// (src/ar08_letter.js, folds/unfolds in code), mini Earth v001 (src/ar08_orbit.js, AR6 globe 12 cm + relay + beam), CALL letters v001
// (+ soft page shadow for >= 3:1 over the photo), page-45 target v001.
// Scene units: metres. Page p.45 lies flat on y = 0 (300 x 240 mm), top of the page toward -Z, reader at +Z.
// ORBIT + LINK: one deterministic clock. The orbit phase is a pure function of the script time, set so the link starts to fall at 0:45
// and is lost (LOS) by ~0:49; the 30 s orbit means the previous LOS window covers ~0:15-0:25, so the beam locks on (AOS) at ~0:25,
// just before CALL HOME. The relay sits 5.1 R out (a little farther than the review's 3.2 R) to keep that gap short.
// CALL: CALL HOME from 0:30 (auto at 0:38). Dial 2.5 s, then 2 rings (1 if the call starts after 0:35.5), pick-up -> kitchen + "Hello?"
// until 0:45, breakup 0:45-0:49, silence. CALL AGAIN restarts from 0:30.
// ?ar=0 on-screen without camera · ?fake=1 test clock (window.__ar08.fakeT = real ms, no audio)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createOrbitScene, CALL_GREEN } from './ar08_orbit.js';
import { createLetter } from './ar08_letter.js';
import { createAudio, VO } from './ar08_audio.js';

// ---------- constants ----------
const PAGE_W = 0.30, PAGE_D = 0.2455;                         // 11 x 9 in page (aspect 1.222), book page 51
const LX = [-0.0288, -0.0081, 0.0116, 0.0288], LY = [0.0078, 0.0075, 0.0075, 0.0075], LN = ['L_C', 'L_A', 'L_L', 'L_L1'], LV = [1, 1, 0.55, 0.2];
const LET_Z = 0.10;                                              // CALL letters float over the front of the page
const ORB_POS = new THREE.Vector3(0, 0.085, -0.03), RELAY = new THREE.Vector3(-0.12, 0.26, 0.10), LINK_FADE = [-0.02, 0.112];
const HS_POS = new THREE.Vector3(-0.125, 0.115, 0.07), LT_POS = new THREE.Vector3(0.125, 0.14, 0.04), LT_END = new THREE.Vector3(0.0, 0.15, 0.085);
const T_DRIFT_A = 10000, T_DRIFT_B = 15000, T_EARTH_A = 12000, T_EARTH_B = 17000, T_HUD = 15000;
const T_CALL = 30000, T_AUTO = 38000, T_BREAK = 45000, T_LOS = 49000, T_CARD_CH = 58000, T_STILL = 65000, T_UNFOLD = 68000, T_ROAM = 76000, T_END = 84000;
const QS = new URLSearchParams(location.search);
const FAKE = QS.get('fake') === '1';

// ---------- math helpers ----------
const clamp01 = x => Math.min(1, Math.max(0, x));
const k = (t, a, b) => clamp01((t - a) / (b - a));
const easeInOut = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const easeOut = x => 1 - Math.pow(1 - x, 3);

// ---------- pure timeline ----------
export function stateAt(t) {
  const S = {};
  S.glow = easeOut(k(t, 0, 800));
  S.letterIn = [0, 1, 2, 3].map(i => easeOut(k(t, 600 + i * 650, 1500 + i * 650)));
  S.flicker = t > 3200 && t < 3800 ? [0.15, 1, 0.3, 0.05, 1, 0.6][Math.floor((t - 3200) / 100)] : 1;   // one bad-line flicker on the Ls
  S.drift = easeOut(k(t, T_DRIFT_A, T_DRIFT_B));
  S.earth = easeInOut(k(t, T_EARTH_A, T_EARTH_B)) * (1 - easeInOut(k(t, 66000, 69000)));
  S.hud = t >= T_HUD && t < T_CARD_CH;
  S.unfold = easeInOut(k(t, T_UNFOLD, T_UNFOLD + 3500));
  S.letterMove = easeInOut(k(t, T_UNFOLD - 500, T_UNFOLD + 2500));
  S.close = easeInOut(k(t, T_UNFOLD - 500, T_UNFOLD + 3000));
  S.end = t >= T_END;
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
lights.add(new THREE.HemisphereLight('#f2fff4', '#0b140d', 1.0));
const keyL = new THREE.DirectionalLight('#ffffff', 1.5); keyL.position.set(-0.4, 0.7, 0.8); lights.add(keyL);
const rimL = new THREE.DirectionalLight('#8fe6a0', 0.6); rimL.position.set(0.5, 0.3, -0.6); lights.add(rimL);

const pageTex = new THREE.TextureLoader().load('./assets/ar08/wys_ar08_page_p51_11x9in_v001.png');
pageTex.colorSpace = THREE.SRGBColorSpace; pageTex.anisotropy = 4;
const page = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W, PAGE_D), new THREE.MeshBasicMaterial({ map: pageTex, toneMapped: false }));
page.rotation.x = -Math.PI / 2;
const worldRoot = new THREE.Group(); worldRoot.add(page); scene.add(worldRoot);
const sprite = (stops, size, w = 128, h = 128) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  stops.forEach(([o, col]) => r.addColorStop(o, col)); g.fillStyle = r; g.fillRect(0, 0, w, h);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size); return s; };
const pageGlow = sprite([[0, 'rgba(143,230,160,0.5)'], [0.4, 'rgba(120,220,150,0.18)'], [1, 'rgba(100,200,130,0)']], 0.30); pageGlow.position.set(0, 0.01, 0.04); worldRoot.add(pageGlow);

// ---------- CALL letters + their page shadow ----------
const gl = new GLTFLoader();
const letters = [];
const c3 = document.createElement('canvas'); c3.width = 256; c3.height = 128; const g3 = c3.getContext('2d'); const rg3 = g3.createRadialGradient(128, 64, 0, 128, 64, 128);
rg3.addColorStop(0, 'rgba(0,0,0,0.88)'); rg3.addColorStop(0.55, 'rgba(0,0,0,0.7)'); rg3.addColorStop(1, 'rgba(0,0,0,0)'); g3.fillStyle = rg3; g3.fillRect(0, 0, 256, 128);
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.20, 0.10), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c3), transparent: true, depthWrite: false, opacity: 0 }));
shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, 0.0015, LET_Z - 0.065); worldRoot.add(shadow);
const lettersLoaded = gl.loadAsync('./assets/ar08/wys_ar08_call_letters_v001.glb').then(g => {
  LN.forEach((n, i) => { const o = g.scene.getObjectByName(n); if (!o) return; o.position.set(0, 0, 0); o.rotation.set(Math.PI / 2, 0, 0);
    o.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.transparent = true; m.material.emissive = new THREE.Color(0x8fe6a0); m.material.emissiveIntensity = 0.45; } });
    const grp = new THREE.Group(); grp.add(o); worldRoot.add(grp); letters.push(grp); });
  return { letters: letters.length };
});

// ---------- handset + coiled cord + keypad glow ----------
const handset = new THREE.Group(); handset.name = 'handset'; worldRoot.add(handset);
function makeCord() {
  const ctrl = [[0, -0.017, 0], [0.002, -0.045, 0.004], [0.018, -0.075, 0.012], [0.045, -0.09, 0.006], [0.07, -0.085, -0.012], [0.085, -0.06, -0.03], [0.095, -0.035, -0.04]].map(a => new THREE.Vector3(...a));
  const centre = new THREE.CatmullRomCurve3(ctrl); const len = centre.getLength();
  const coils = Math.round(len / 0.0042), N = coils * 8, rHel = 0.0052, fr = centre.computeFrenetFrames(N, false);
  const pts = []; for (let i = 0; i <= N; i++) { const u = i / N, c = centre.getPointAt(u), a = 2 * Math.PI * coils * u, fade = Math.min(1, i / 10);
    pts.push(c.clone().addScaledVector(fr.normals[i], Math.cos(a) * rHel * fade).addScaledVector(fr.binormals[i], Math.sin(a) * rHel * fade)); }
  const g = new THREE.Group(); g.name = 'cord';
  const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N, 0.0016, 4, false), new THREE.MeshStandardMaterial({ color: '#1a1b1d', roughness: 0.55 }));
  const end = new THREE.Mesh(new THREE.CircleGeometry(0.0016, 10), new THREE.MeshStandardMaterial({ color: '#b07a4a', roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide }));
  end.position.copy(pts[pts.length - 1]); end.lookAt(pts[pts.length - 1].clone().add(pts[pts.length - 1].clone().sub(pts[pts.length - 2])));
  g.add(wire, end); return g;
}
const keyGlow = sprite([[0, 'rgba(200,255,215,0.9)'], [0.35, 'rgba(143,230,160,0.4)'], [1, 'rgba(143,230,160,0)']], 0.07); keyGlow.position.set(0, 0.06, 0.03);
const handsetLoaded = gl.loadAsync('./assets/ar08/wys_ar08_handset_v001.glb').then(g => { handset.add(g.scene, makeCord(), keyGlow); return { handset: true }; });

// ---------- the letter ----------
const L = createLetter(); worldRoot.add(L.group);

// ---------- mini Earth + relay + beam ----------
let O = null, F_DROP = 0;
const tl = new THREE.TextureLoader(), loadTex = f => new Promise((res, rej) => tl.load('./assets/ar06/' + f, res, undefined, rej));
const orbitLoaded = Promise.all(['T_earth_day_2048.jpg', 'T_earth_night_2048.jpg', 'T_earth_clouds_1024.jpg'].map(loadTex)).then(([day, night, clouds]) => {
  O = createOrbitScene({ day, night, clouds }, { relay: RELAY, linkFade: LINK_FADE }); O.group.position.copy(ORB_POS); worldRoot.add(O.group);
  worldRoot.updateMatrixWorld(true); F_DROP = O.dropStart();
  return { orbit: true, dropStartOrbitSec: +F_DROP.toFixed(2), los: O.losWindow() };
});
// after LOS the orbit runs at 0.45x so the station stays out of the relay's view until the Earth fades (no second AOS on screen)
const phaseAt = (t) => { const te = t < T_LOS ? t : T_LOS + (t - T_LOS) * 0.45; const s = ((te / 1000 - T_BREAK / 1000 + F_DROP) % 30 + 30) % 30; return s / 30 * Math.PI * 2; };

// ---------- state ----------
const state = { phase: 'loading', ar: false, tracking: false, t: 0, lastR: 0, played: new Set(), sfx: new Set(), userScale: 1, userYaw: 0, C: null, calls: 0, link: 0, bars: 0 };
const audio = FAKE ? null : createAudio('./assets/ar08/audio/');
const sfx = (k) => { if (audio) audio.cue(k, 0); };
const pickUp = () => state.C === null ? null : state.C + 2500 + 2500 * (state.C <= 35500 ? 2 : 1);
function callHome(src = 'tap') {
  const t = state.t; if (state.phase !== 'running' || state.C !== null || t < T_CALL || t >= T_BREAK - 3000 || (state.ar && !state.tracking)) return false;
  state.C = src === 'auto' ? T_AUTO : t; state.calls++; state.callBy = src; if (audio && src === 'tap') audio.ui(); return true;
}
function callStatus(t) {
  const P = pickUp(); if (P === null) return '';
  if (t < state.C + 2500) return 'DIALLING'; if (t < P) return 'RINGING'; if (t < T_BREAK) return 'CONNECTED · HOME';
  if (t < T_LOS) return 'BREAKING UP'; return 'NO SIGNAL';
}
const STUTTER = ['He— …', '— —llo? I —', '… — —', '—'];
function homeCaption(t) {
  const P = pickUp(); if (P === null || t < P) return '';
  if (t < P + 2200) return 'Hello?';
  if (t < T_BREAK) return '(warm, happy talk you can’t quite make out)';
  if (t < T_LOS) return STUTTER[Math.min(3, Math.floor((t - T_BREAK) / 1000))];
  return '';
}

// ---------- apply state -> scene ----------
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
function apply(S, t, dt) {
  // glow + CALL letters (they fade with the signal once the link starts to drop)
  pageGlow.material.opacity = S.glow * (0.55 + 0.45 * Math.sin(t / 380)) * (1 - 0.6 * S.drift) + 0.2 * S.earth;
  const sig = t < T_BREAK ? 1 : clamp01(state.link);
  let maxA = 0;
  letters.forEach((grp, i) => { const e = S.letterIn[i]; const a = e * LV[i] * (i < 2 ? 1 : S.flicker) * sig * (1 - S.close);
    grp.visible = a > 0.003; maxA = Math.max(maxA, a);
    grp.position.set(LX[i], 0.012 + LY[i] + 0.03 * e + 0.003 * Math.sin(t / 900 + i * 1.1) * e - 0.03 * (1 - e), LET_Z);
    grp.scale.setScalar(Math.max(0.001, 0.25 + 0.75 * e)); grp.children[0].traverse(m => { if (m.isMesh) m.material.opacity = a; }); });
  shadow.material.opacity = Math.min(1, maxA * 1.2) * easeOut(k(t, 300, 1200));
  // handset + letter drift up out of the page, then hang there bobbing
  const d = S.drift, bob = (ph) => 0.004 * Math.sin(t / 1300 + ph);
  handset.visible = letterVisible(d); handset.position.copy(HS_POS).multiplyScalar(1).setY(0.01 + (HS_POS.y - 0.01) * d + bob(0) * d);
  handset.rotation.set(0.05 * Math.sin(t / 2100), 0.45 + 0.06 * Math.sin(t / 2600), 0.18 + 0.04 * Math.sin(t / 1900));
  handset.scale.setScalar(Math.max(0.001, 0.4 + 0.6 * d) * state.userScale);
  const P = pickUp(); let kg = 0.25;
  if (P !== null) { if (t < P) kg = 0.55 + 0.45 * Math.abs(Math.sin(t / 260)); else kg = 1; if (t >= T_BREAK) kg *= sig; if (t >= T_LOS) kg = 0; }
  keyGlow.material.opacity = kg * d * (t < T_STILL ? 1 : 0.15);
  // the letter: beside the handset, folded; at 1:08 it comes forward and unfolds into the postcard
  const lm = S.letterMove;
  L.group.visible = letterVisible(d);
  _v.copy(LT_POS).setY(0.01 + (LT_POS.y - 0.01) * d + bob(1.7) * d * (1 - lm)); L.group.position.copy(_v).lerp(LT_END, lm);
  L.group.rotation.set(0.12 * (1 - lm) - 0.25 * lm, -0.35 * (1 - lm), 0.05 * (1 - lm) + 0.01 * Math.sin(t / 2400));
  L.group.scale.setScalar(Math.max(0.001, (0.4 + 0.6 * d) * (1 + 0.25 * lm)) * state.userScale);
  L.setUnfold(S.unfold);
  // mini Earth, station, relay, beam
  if (O) {
    O.group.visible = S.earth > 0.01; O.group.scale.setScalar(Math.max(0.001, (0.5 + 0.5 * S.earth)) * state.userScale);
    O.earth.setOpacity(S.earth);
    O.setPhase(phaseAt(t)); O.update(dt);
    // before the first AOS (~0:28) the relay has no lock yet: no beam, NO SIGNAL (the geometry alone would show a brief partial link at 0:15-0:18)
    const locked = t >= 26000;
    state.link = locked ? O.state.link : 0; state.bars = locked ? O.state.bars : 0; state.los = locked ? O.state.los : true;
    O.beam.visible = O.core.visible = O.spot.visible = S.earth > 0.5 && locked; O.sat.visible = S.earth > 0.05;
  }
}
const letterVisible = (d) => d > 0.002;

// ---------- labels (HTML + SVG hairlines) ----------
const LABS = [
  { id: 'relay', text: 'RELAY SATELLITE', a: 20000, b: 30000, dx: 40, dy: -30, pos: () => O && O.sat.getWorldPosition(_w) },
  { id: 'station', text: 'THE STATION', a: 22000, b: 30000, dx: 46, dy: 44, pos: () => O && O.station.getWorldPosition(_w) },
];
const svg = document.getElementById('hair');
for (const Lb of LABS) {
  Lb.d = document.createElement('div'); Lb.d.className = 'lab'; Lb.d.textContent = Lb.text; document.getElementById('labels').appendChild(Lb.d);
  Lb.line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); Lb.dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); Lb.dot.setAttribute('r', 5);
  svg.appendChild(Lb.line); svg.appendChild(Lb.dot); Lb.e = 0; Lb.state = {};
}
function updateLabels(t, hidden, dt) {
  const W = window.innerWidth, H = window.innerHeight, rc = r3.renderer.domElement.getBoundingClientRect();
  for (const Lb of LABS) {
    const on = !!O && t >= Lb.a && t < Lb.b && !hidden; Lb.e = clamp01(Lb.e + (on ? 1 : -1) * dt / 300);
    if (!O) continue; Lb.pos(); _v.copy(_w).project(r3.camera);
    const ax = rc.left + (_v.x + 1) / 2 * rc.width, ay = rc.top + (1 - _v.y) / 2 * rc.height, ok = _v.z < 1 && Lb.e > 0.01;
    const bw = Lb.d.offsetWidth, bh = Lb.d.offsetHeight;
    let x = ax + Lb.dx - (Lb.dx < 0 ? bw : 0), y = ay + Lb.dy - bh / 2;
    x = Math.min(W - 4 - bw, Math.max(4, x)); y = Math.min(H - 150 - bh, Math.max(120, y));
    const lx = Lb.dx < 0 ? x + bw : x, ly = y + bh / 2, e = Lb.e;
    Lb.line.setAttribute('x1', ax); Lb.line.setAttribute('y1', ay); Lb.line.setAttribute('x2', ax + (lx - ax) * e); Lb.line.setAttribute('y2', ay + (ly - ay) * e);
    Lb.dot.setAttribute('cx', ax); Lb.dot.setAttribute('cy', ay);
    Lb.line.style.opacity = ok ? 1 : 0; Lb.dot.style.opacity = ok ? 1 : 0; Lb.d.style.opacity = ok ? clamp01(e * 1.5 - 0.5) : 0;
    Lb.d.style.transform = `translate(${x}px, ${y}px)`;
    Lb.state = { text: Lb.text, shown: ok && e > 0.6, x: Math.round(x), y: Math.round(y), ax: Math.round(ax), ay: Math.round(ay) };
  }
}

// ---------- resize / camera ----------
let pull = 1;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); pull = Math.max(1, 0.75 / camera.aspect);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();
const _cpos = new THREE.Vector3(), _cat = new THREE.Vector3(), _off = new THREE.Vector3(), _ta = new THREE.Vector3(), _oa = new THREE.Vector3();
function placeCamera(S, t) {
  if (state.ar) return;
  if (QS.get('cam') === 'top') { camera.position.set(0, 0.8, 0.02); camera.lookAt(0, 0, -0.02); return; }
  const d = S.drift;
  _cat.set(0, 0.03, 0.06).lerp(_ta.set(0, 0.16, 0), d);                            // opener on the letters -> the whole scene
  _off.set(0, 0.24, 0.36).lerp(_oa.set(0, 0.20, 0.64), d);
  _cat.lerp(_ta.copy(LT_END).add(_w.set(0, 0.025, 0)), S.close); _off.lerp(_oa.set(0, 0.06, 0.54), S.close);   // 1:08 close on the postcard (room above it for the field note)
  const yaw = 0.14 * Math.sin(Math.max(0, t - T_DRIFT_B) / 9000) * d * (1 - S.close) + state.userYaw;
  _off.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  _cpos.copy(_off).multiplyScalar(pull).add(_cat); camera.position.copy(_cpos); camera.lookAt(_cat);
}

// ---------- experience ----------
const $ = (id) => document.getElementById(id);
const AR_WANTED = !FAKE && QS.get('ar') !== '0';
const NOTES = [
  { a: 300, b: 6000, text: '19:30 GMT · ORBIT 10', mono: true },
  { a: 6000, b: 11500, text: 'Free time. You float to a quiet corner and call home.' },
  { a: 17500, b: 24500, text: 'NO SIGNAL YET · WAITING FOR THE RELAY SATELLITE', mono: true },
  { a: T_STILL, b: T_UNFOLD, text: 'You hold the phone a moment longer.' },
];
const FN = {
  home: ['FIELD NOTES · CALLING HOME', 'The station has an internet phone the crew can use to call family in their free time. Families also get video calls, usually once a week and on holidays. Calls can drop when the station moves out of satellite range.'],
  roam: ['FIELD NOTES · ROAMING', 'No signal on your phone up here. No international rates either.'],
};
let r3 = { renderer, scene, camera };
const textAt = (list, t) => { for (const c of list) if (t >= c.a && t < c.b) return c; return null; };
function setText(id, txt) { const el = $(id); if (!el) return; if (txt && el.textContent !== txt) el.textContent = txt; el.classList.toggle('on', !!txt); }
function status(msg) { setText('status', msg || ''); }
function rawMs() { if (FAKE) return window.__ar08.fakeT || 0; return audio.started ? audio.now() : 0; }
const caps = VO.map(v => ({ a: v.cue * 1000, b: (v.cue + v.dur + 0.4) * 1000, text: v.text, id: v.id }));
const where = () => !O ? '' : O.state.overPacific ? 'OVER THE PACIFIC' : `${Math.abs(O.state.lat).toFixed(0)}°${O.state.lat >= 0 ? 'N' : 'S'} ${Math.abs(O.state.lon).toFixed(0)}°${O.state.lon >= 0 ? 'E' : 'W'}`;

function advance(r) {
  const dt = Math.min(1000, Math.max(0, r - state.lastR)); state.lastR = r;
  if (state.phase !== 'running') return 0;
  state.t += dt; if (state.C === null && state.t >= T_AUTO) callHome('auto'); return dt;
}
function beginTimeline(from = 0) { if (audio) { if (state.phase !== 'running') audio.start(); audio.seek(from); } state.phase = 'running';
  Object.assign(state, { t: from, lastR: rawMs(), C: null, callBy: '' }); state.played.clear(); state.sfx.clear();
  for (const v of caps) if (v.a < from) state.played.add(v.id); }

let lastRt = performance.now();
function tick() {
  const r = rawMs(); const dt = advance(r); const t = state.t;
  const S = stateAt(t);
  const running = state.phase === 'running', lost = state.ar && !state.tracking;
  const fdt = FAKE ? Math.max(dt, 16) : Math.min(100, performance.now() - lastRt);
  apply(S, t, fdt); placeCamera(S, t);
  if (running) {
    for (const v of caps) if (!state.played.has(v.id) && t >= v.a) { state.played.add(v.id); if (audio && t < v.a + 1500) audio.cue(v.id, 0); }
    const once = (id, ok, fn) => { if (!state.sfx.has(id) && ok) { state.sfx.add(id); if (audio) fn(); } };
    const P = pickUp();
    once('chirps', t >= 25000, () => audio.chirps(true)); once('chirps-off', t >= T_BREAK, () => audio.chirps(false));
    if (state.C !== null) { once('dial' + state.calls, t >= state.C, () => audio.cue('dial'));
      for (let i = 0; i < (state.C <= 35500 ? 2 : 1); i++) once('ring' + i + '-' + state.calls, t >= state.C + 2500 + 2500 * i, () => audio.cue('ring'));
      once('kitchen' + state.calls, t >= P && t < T_BREAK, () => audio.kitchenStart()); once('break' + state.calls, t >= T_BREAK, () => audio.breakup()); }
    once('paper', t >= T_UNFOLD, () => audio.cue('paper'));
    // captions: CAPCOM first, else the home voice
    const cap = textAt(caps, t), home = cap ? '' : homeCaption(t);
    setText('cap-who', cap ? 'CAPCOM' : home ? 'HOME' : ''); $('cap-txt').textContent = cap ? cap.text : home;
    $('caption').classList.toggle('on', !!(cap || home)); $('caption').classList.toggle('home', !cap && !!home);
    let n = textAt(NOTES, t); if (!n && t >= T_CALL && state.C === null && t < T_AUTO) n = { text: 'TAP CALL HOME', mono: true };
    setText('note', n ? n.text : ''); $('note').classList.toggle('mono', !!(n && n.mono));
    // HUD
    const hud = S.hud && !lost;
    $('h-where').classList.toggle('on', hud); $('h-bars').classList.toggle('on', hud);
    const wt = '8 km/s · ' + where(); if ($('where').textContent !== wt) $('where').textContent = wt;
    const bt = state.bars > 0 ? '▮'.repeat(state.bars) + '▯'.repeat(4 - state.bars) : 'NO SIGNAL'; if ($('bars').textContent !== bt) $('bars').textContent = bt;
    const cs = callStatus(t); $('h-call').classList.toggle('on', hud && !!cs); if (cs && $('callst').textContent !== cs) $('callst').textContent = cs;
    $('los').classList.toggle('on', t >= T_LOS && t < T_CARD_CH && !lost);
    $('call-wrap').hidden = !(t >= T_CALL && state.C === null && t < T_AUTO) || lost;
    const fn = t >= T_CARD_CH && t < T_STILL ? FN.home : t >= T_ROAM && t < T_END ? FN.roam : null;
    if (fn) { setText('fn-tag', fn[0]); setText('fn-body', fn[1]); } $('fieldnote').classList.toggle('on', !!fn && !lost);
    $('card').hidden = !S.end;
  }
  const R = r3.renderer; R.render(r3.scene, r3.camera);
  const now = performance.now(), ldt = FAKE ? Math.max(dt, 16) : now - lastRt; lastRt = now;
  updateLabels(t, lost, ldt);
  Object.assign(window.__ar08, { last: S, t, raw: r });
}
function loop() { tick(); requestAnimationFrame(loop); }

async function startAR() {
  const { MindARThree } = await import('mindar-image-three');
  const mindar = new MindARThree({ container: $('ar'), imageTargetSrc: './assets/ar08/wys_ar08_target_p51_11x9in_v001.mind',
    uiLoading: 'no', uiScanning: 'no', uiError: 'no', filterMinCF: 0.0001, filterBeta: 0.001 });
  const R = mindar.renderer;
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping;
  mindar.scene.add(lights);
  const anchor = mindar.addAnchor(0);
  worldRoot.rotation.set(Math.PI / 2, 0, 0); worldRoot.scale.setScalar(1 / PAGE_W); page.visible = false;
  anchor.group.add(worldRoot);
  anchor.onTargetFound = () => { state.tracking = true; status(''); if (state.phase !== 'running') beginTimeline(); };
  anchor.onTargetLost = () => { state.tracking = false; status('Point the camera at page 51'); };
  status('Point the camera at page 51');
  await mindar.start(); arCam = mindar;
  renderer.domElement.style.display = 'none';
  mindar.scene.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture;
  r3 = { renderer: R, scene: mindar.scene, camera: mindar.camera }; state.ar = true;
}
async function onStart() {
  $('start').hidden = true; await audio.unlock(); audio.ui();
  if (AR_WANTED) {
    try { await startAR(); return; }
    catch (e) { console.warn('AR unavailable, playing on screen', e); state.arError = String(e); status('No camera available, so the call plays on screen.'); setTimeout(() => status(''), 4000); }
  }
  beginTimeline();
}
function restart(from = 0) {
  if (audio) audio.stop();
  $('card').hidden = true; state.phase = 'idle'; resetCard();
  if (!state.ar || state.tracking) beginTimeline(from); else status('Point the camera at page 51');
}

// pinch to resize (two fingers anywhere but the buttons); one finger drags round the scene when there is no camera
const ptrs = new Map(); let pinch0 = null, drag0 = null;
window.addEventListener('pointerdown', (e) => { if (state.roomOpen || (e.target.closest && e.target.closest('button'))) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 1) drag0 = { x: e.clientX, yaw: state.userYaw };
  if (ptrs.size === 2) { drag0 = null; const [a, b] = [...ptrs.values()]; pinch0 = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: state.userScale }; } });
window.addEventListener('pointermove', (e) => { if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 1 && drag0 && !state.ar) state.userYaw = drag0.yaw - (e.clientX - drag0.x) / 260;
  if (ptrs.size === 2 && pinch0) { const [a, b] = [...ptrs.values()]; state.userScale = Math.min(2.2, Math.max(0.6, pinch0.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.max(20, pinch0.d))); } });
const endPtr = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = null; if (!ptrs.size) drag0 = null; };
window.addEventListener('pointerup', endPtr); window.addEventListener('pointercancel', endPtr);

window.__ar08 = { ready: false, fake: FAKE, state, stateAt, fakeT: 0, last: null, t: 0, programs: () => renderer.info.programs.length,
  tris: () => renderer.info.render.triangles, calls: () => renderer.info.render.calls, start: () => onStart(), tick: () => tick(), parts: () => ({ handset, letter: L, keyGlow }),   // parts(): used by tools/export_ar08_room_glb.mjs
  orbit: () => O, labels: () => LABS.map(Lb => ({ id: Lb.id, ...Lb.state })), callHome, callAgain: () => restart(T_CALL), pickUp,
  game: () => ({ t: Math.round(state.t), C: state.C, callBy: state.callBy, calls: state.calls, P: pickUp(), link: +state.link.toFixed(2), bars: state.bars, los: !!state.los,
    status: callStatus(state.t), where: where(), unfold: +(stateAt(state.t).unfold).toFixed(2) }),
  missingAudio: () => audio ? audio.missing : null };
$('start-btn').addEventListener('click', onStart);
$('call').addEventListener('click', () => callHome('tap'));
$('again').addEventListener('click', () => restart(T_CALL));
$('restart').addEventListener('click', () => restart(0));
$('exit').addEventListener('click', () => { if (audio) audio.stop(); $('card').hidden = true; state.phase = 'idle'; status('Back to the page. Orbit 11 is at 21:00.'); });

Promise.all([lettersLoaded, handsetLoaded, orbitLoaded, audio ? audio.loaded : null]).then(([li, hi, oi]) => {
  renderer.compile(scene, camera);
  for (const t of [3000, 20000, 40000, 47000, 70000]) { const S = stateAt(t); apply(S, t, 16); placeCamera(S, t); renderer.render(scene, camera); }
  apply(stateAt(0), 0, 16);
  window.__ar08.info = { ...li, ...hi, ...oi, letter: L.info, programsAfterPrewarm: renderer.info.programs.length };
  window.__ar08.ready = true;
  if (FAKE) { $('start').hidden = true; beginTimeline(); }
  else { state.phase = 'idle'; $('start-btn').disabled = false; $('start-btn').textContent = 'TAP TO START'; }
  if (!FAKE) requestAnimationFrame(loop); else tick();
}).catch((e) => { window.__ar08 && (window.__ar08.error = String(e)); console.error(e); const b = $('start-btn'); if (b) b.textContent = 'Could not load: ' + e.message; });

// ---------- COULD YOU? 8 (book page 53) on the end card, then the closing line ----------
function resetCard() {
  $('card-k').textContent = 'COULD YOU? 8'; $('card-h').textContent = 'What would you miss most after six months away from everyone you love?';
  $('card-p').textContent = '1 point if you can name it in one word.'; $('card-q').hidden = false; $('card-end').hidden = true; state.answer = null;
}
function answerCard(a) {
  state.answer = a; if (audio) audio.ui();
  try { localStorage.setItem('wys.ar8.couldyou', JSON.stringify({ answer: a, at: new Date().toISOString() })); } catch (e) {}
  $('card-k').textContent = a === 'yes' ? 'COULD YOU? 8 · +1 POINT' : 'COULD YOU? 8 · NO POINT';
  $('card-h').textContent = 'You learn which things not to tell them at all.'; $('card-p').textContent = 'Back to the page. Orbit 11 is at 21:00.';
  $('card-q').hidden = true; $('card-end').hidden = false;
}
$('q-yes').addEventListener('click', () => answerCard('yes')); $('q-no').addEventListener('click', () => answerCard('no'));

// ---------- PLACE IN ROOM + SKIP TO 3D MODEL: the handset + open postcard at real size -> photo with the phone's own AR camera ----------
let roomLoad = null;
function preloadRoom() { if (!roomLoad) roomLoad = import('https://cdn.jsdelivr.net/npm/@google/model-viewer@3.5.0/dist/model-viewer.min.js').catch(e => { state.roomError = String(e); }); return roomLoad; }
// iOS Quick Look / Android Scene Viewer cannot start AR while this page still holds the camera: release it while the room view is open.
let arCam = null;
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function pauseCamera() { if (arCam && !arCam._wysPaused) { try { arCam.stop(); arCam._wysPaused = true; } catch (e) { console.warn('camera pause', e); } } }
async function resumeCamera() { if (arCam && arCam._wysPaused) { arCam._wysPaused = false; try { await arCam.start(); } catch (e) { console.warn('camera resume', e); } } }
let skipped = false;
async function openRoom(fromSkip) {
  skipped = fromSkip; if (fromSkip) $('start').hidden = true;
  pauseCamera();
  const mv = $('room-mv'); $('room').hidden = false; state.roomOpen = true;
  $('room-place').hidden = true; $('room-hint').textContent = 'Loading the 3D model…';
  await preloadRoom();
  if (!mv.getAttribute('src')) mv.setAttribute('src', './assets/ar08/wys_ar08_room_v001.glb');
  try { await mv.updateComplete; } catch (e) {}
  const canAR = !!mv.canActivateAR;
  $('room-place').hidden = !canAR;
  $('room-hint').textContent = !canAR ? 'Drag to turn it. Room placement needs a phone with AR.'
    : IS_IOS ? 'Drag to turn it. Tap PLACE IN ROOM, point at a desk, then the white shutter button takes a photo with it.'
    : 'Drag to turn it. Tap PLACE IN ROOM, point at a desk, then take a screenshot for a photo with it.';
}
function closeRoom() { $('room').hidden = true; state.roomOpen = false; resumeCamera(); if (skipped) { skipped = false; $('start').hidden = false; } }
$('skip-btn').addEventListener('click', () => openRoom(true));
$('place2').addEventListener('click', () => openRoom(false));
$('room-place').addEventListener('click', () => { pauseCamera(); $('room-mv').activateAR(); });
$('room-close').addEventListener('click', closeRoom);
