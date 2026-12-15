// AR8 CALL · mini Earth scene (code, approved plan 2026-12-09): the AR6 globe (src/ar06_earth.js, NASA maps) at 12 cm across with a
// CALL-green rim, the station racing round its 51.6 deg orbit (1 orbit in 30 s, as the script asks: visibly faster than STARE), a relay
// satellite fixed high above, and a thin green beam from the satellite down to the station.
// The link is GEOMETRIC: it fades as the straight line satellite -> station grazes the Earth's limb and drops when the station passes
// behind the Earth (as seen from the relay). Then the beam ends on the limb and the station slides on without it: LOS.
// Ascending node at lon -70 (90 deg from the Pacific face) so the orbit is seen open, as an ellipse, not edge-on.
// Scale is for reading, not true: orbit 1.15 R (real ISS ~1.06 R), relay ~3.2 R (real GEO ~6.6 R).
// createOrbitScene(tex, opts) -> { group, earth, setPhase(u), update(dtMs), state, losWindow(), info }.
import * as THREE from 'three';
import { createEarth, latLon } from './ar06_earth.js';

export const CALL_GREEN = new THREE.Color('#8fe6a0');
const INC = THREE.MathUtils.degToRad(51.6);
const sprite = (stops, size) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => r.addColorStop(o, col)); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size); return s; };

function relaySatellite(s = 1) {
  const g = new THREE.Group(); g.name = 'relay_satellite';
  const gold = new THREE.MeshStandardMaterial({ color: '#c9a24a', metalness: 0.8, roughness: 0.35 });
  const panel = new THREE.MeshStandardMaterial({ color: '#1b2a5c', metalness: 0.3, roughness: 0.4, emissive: '#0a1430', emissiveIntensity: 0.6 });
  const white = new THREE.MeshStandardMaterial({ color: '#e8eaec', roughness: 0.5 });
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.010, 0.012), gold));
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.0006, 0.010), panel); p.position.x = sx * 0.019; g.add(p);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.0008, 0.0008), white); arm.position.x = sx * 0.0075; g.add(arm); }
  // dish on the face toward the Earth (local -Z); the whole satellite is turned with lookAt so -Z aims at the station
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 8, 0, Math.PI * 2, 0, 0.9), white); dish.material.side = THREE.DoubleSide;
  dish.rotation.x = Math.PI / 2; dish.position.z = -0.010; g.add(dish);
  g.scale.setScalar(s); return g;
}

export function createOrbitScene(tex, { radius = 0.06, period = 30, node = -70, relay = new THREE.Vector3(-0.11, 0.155, 0.03), linkFade = [-0.02, 0.10] } = {}) {
  const group = new THREE.Group(); group.name = 'ar08_orbit';
  const E = createEarth(tex, { radius, segs: 64 }); group.add(E.group);
  E.atmosphere.material.uniforms.teal.value.copy(CALL_GREEN);
  // face the Pacific (lon -160) toward the reader (+Z)
  const p = latLon(0, -160); E.group.rotation.y = -Math.atan2(p.x, p.z);
  const R_ORB = radius * 1.15;
  const orbPos = (u, out = new THREE.Vector3()) => {
    const lat = Math.asin(Math.sin(INC) * Math.sin(u)) * 180 / Math.PI, lon = node + Math.atan2(Math.cos(INC) * Math.sin(u), Math.cos(u)) * 180 / Math.PI;
    return out.copy(latLon(lat, lon, R_ORB));
  };
  // orbit line + station (in the tilt frame, so the Earth can spin under them)
  const pts = []; for (let i = 0; i < 180; i++) pts.push(orbPos(i / 180 * Math.PI * 2));
  const orbit = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 240, 0.0005, 5, true),
    new THREE.MeshBasicMaterial({ color: CALL_GREEN, transparent: true, opacity: 0.55, toneMapped: false })); E.tilt.add(orbit);
  const station = new THREE.Group(); station.name = 'station'; E.tilt.add(station);
  station.add(new THREE.Mesh(new THREE.SphereGeometry(0.0018, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })));
  const halo = sprite([[0, 'rgba(255,255,255,0.95)'], [0.2, 'rgba(170,255,190,0.55)'], [0.55, 'rgba(143,230,160,0.15)'], [1, 'rgba(143,230,160,0)']], 0.022); station.add(halo);
  // relay satellite (fixed in the scene, not spinning)
  const sat = relaySatellite(1); sat.position.copy(relay); group.add(sat);
  // beam: a narrow green cone from the dish to the station (or to the limb, once the Earth is in the way) + a bright core line
  const beamMat = new THREE.MeshBasicMaterial({ color: CALL_GREEN, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const beamGeo = new THREE.ConeGeometry(1, 1, 24, 1, true); beamGeo.translate(0, -0.5, 0); beamGeo.rotateX(-Math.PI / 2);   // apex at 0, opening along +Z, length 1
  const beam = new THREE.Mesh(beamGeo, beamMat); beam.name = 'beam'; group.add(beam);
  const coreGeo = new THREE.CylinderGeometry(0.00035, 0.00035, 1, 6, 1, true); coreGeo.translate(0, 0.5, 0); coreGeo.rotateX(Math.PI / 2);
  const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: '#d9ffe2', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); group.add(core);
  const spot = sprite([[0, 'rgba(200,255,210,0.8)'], [0.4, 'rgba(143,230,160,0.25)'], [1, 'rgba(143,230,160,0)']], 0.016); group.add(spot);

  const state = { u: 0, link: 1, bars: 4, los: false, clearance: 0, overPacific: true, lat: 0, lon: 0 };
  const _s = new THREE.Vector3(), _a = new THREE.Vector3(), _d = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();
  let spinT = 0;
  /** link 0..1 for the station at world position s (geometry only) */
  function linkAt(s) {
    group.updateMatrixWorld(true); _c.setFromMatrixPosition(E.group.matrixWorld);
    sat.getWorldPosition(_a); _d.copy(s).sub(_a); const L = _d.length(); _d.divideScalar(L);
    const t = Math.min(L, Math.max(0, _c.clone().sub(_a).dot(_d)));                 // closest approach of the segment to the Earth's centre
    const scale = new THREE.Vector3().setFromMatrixScale(group.matrixWorld).x;
    const clear = (_a.clone().addScaledVector(_d, t).distanceTo(_c) / scale - radius * 1.035) / radius;   // in Earth radii, above the rim
    return { clear, link: THREE.MathUtils.smoothstep(clear, linkFade[0], linkFade[1]), L, dir: _d.clone(), a: _a.clone() };
  }
  function setPhase(u) {
    state.u = u; orbPos(u, station.position);
    // Earth turns under the orbit: 22.5 deg per orbit (one 90-minute orbit of a 24-hour day)
    E.spin.rotation.y = -THREE.MathUtils.degToRad(22.5) * (u / (Math.PI * 2));
    station.getWorldPosition(_s); const r = linkAt(_s);
    state.clearance = +r.clear.toFixed(3); state.link = r.link; state.bars = Math.ceil(r.link * 4 - 0.05); state.los = r.link < 0.02;
    // beam end: the station, or the first point where the line meets the Earth's rim
    const scale = new THREE.Vector3().setFromMatrixScale(group.matrixWorld).x; let len = r.L;
    _c.setFromMatrixPosition(E.group.matrixWorld); const oc = r.a.clone().sub(_c), b = oc.dot(r.dir), cc = oc.lengthSq() - Math.pow(radius * 1.035 * scale, 2), disc = b * b - cc;
    if (disc > 0) { const hit = -b - Math.sqrt(disc); if (hit > 0 && hit < len) len = hit; }
    sat.lookAt(_s); sat.rotateY(Math.PI);                                              // dish (-Z) toward the station
    const endW = r.a.clone().addScaledVector(r.dir, len);                        // world
    const startL = group.worldToLocal(r.a.clone());
    for (const m of [beam, core]) { m.position.copy(startL); m.updateMatrixWorld(true); m.lookAt(endW); }   // +Z (the beam's length) toward the end
    const lenL = len / scale, w = 0.0055 * (0.25 + 0.75 * r.link);
    beam.scale.set(w, w, lenL); core.scale.set(1, 1, lenL);
    beamMat.opacity = 0.10 + 0.22 * r.link; core.material.opacity = 0.25 + 0.75 * r.link;
    spot.position.copy(group.worldToLocal(endW.clone())); spot.material.opacity = 0.35 + 0.65 * r.link;
    halo.material.opacity = 0.45 + 0.55 * r.link;
    // where is the station? (Earth-fixed lat/lon under it)
    E.spin.updateMatrixWorld(true); const local = E.spin.worldToLocal(_s.clone()).normalize();
    state.lat = Math.asin(local.y) * 180 / Math.PI; state.lon = Math.atan2(-local.z, local.x) * 180 / Math.PI;
    state.overPacific = state.lon > 150 || state.lon < -100;
  }
  /** orbit-seconds of the first moment the link starts to fall (link < 0.99 after being full), sampled over one orbit */
  function dropStart() { let prev = 0; for (let i = 0; i <= 1440; i++) { const u = i / 1440 * Math.PI * 2; orbPos(u, _s); E.tilt.updateMatrixWorld(true); E.tilt.localToWorld(_s);
    const l = linkAt(_s).link; if (prev >= 0.99 && l < 0.99) { setPhase(state.u); return u / (2 * Math.PI) * period; } prev = l; } setPhase(state.u); return null; }
  /** the first LOS window (phase where the link drops below 0.02), sampled over one orbit */
  function losWindow() {
    const out = []; let inLos = false, a = 0;
    for (let i = 0; i <= 720; i++) { const u = i / 720 * Math.PI * 2; orbPos(u, _s); E.tilt.updateMatrixWorld(true); E.tilt.localToWorld(_s);
      const l = linkAt(_s).link < 0.02; if (l && !inLos) { inLos = true; a = u; } if (!l && inLos) { inLos = false; out.push([a, u]); } }
    if (inLos) out.push([a, Math.PI * 2]);
    setPhase(state.u); return out.map(([a, b]) => ({ fromU: +a.toFixed(3), toU: +b.toFixed(3), fromSec: +(a / (2 * Math.PI) * period).toFixed(2), toSec: +(b / (2 * Math.PI) * period).toFixed(2) }));
  }
  setPhase(0);
  return {
    group, earth: E, sat, beam, core, spot, station, state, setPhase, losWindow, dropStart, period,
    // sun mostly from the reader side, so the Pacific face is in daylight
    update(dtMs) { E.sunWorld.set(0.55, 0.35, 1).normalize(); E.update(dtMs); },
    info: { earthCm: radius * 200, orbitR: +(R_ORB / radius).toFixed(2), relayR: +(relay.length() / radius).toFixed(2), period },
  };
}
