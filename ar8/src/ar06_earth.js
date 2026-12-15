// AR6 STARE globe: a full Earth built in code (no GLB), shared by ar06_globe_review.html and the AR6 app.
// Maps (assets/ar06, NASA public domain, built by 06_2D_ASSETS/AR06_STARE/make_earth_maps_v001.py):
//   T_earth_day_2048.jpg (Blue Marble, cloud-free), T_earth_night_2048.jpg (DMSP city lights only), T_earth_clouds_1024.jpg (cloud opacity).
// Layers: earth (day lit by the sun, city lights on the night side, clouds dim the lights), cloud shell (drifts on its own),
// atmosphere shell (fresnel rim: teal #00A6A6 at the edge, bright on the day side, faint on the night side).
// The sun is a direction in the globe's OBJECT space (uniform `sun`), so lighting is unaffected by AR anchors / room lights.
// Geography: lon 0 at +X, lon 90E at -Z, north = +Y (three.js SphereGeometry UVs). latLon() gives the same frame for markers.
import * as THREE from 'three';

export const TEAL = new THREE.Color('#00a6a6');
const _inv = new THREE.Matrix4();
export function latLon(lat, lon, r = 1) {
  const a = THREE.MathUtils.degToRad(lat), b = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b)).multiplyScalar(r);
}

const V = `varying vec2 vUv; varying vec3 on; varying vec3 n; varying vec3 vv;
void main(){ vUv = uv; on = normalize(position); n = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.);
vv = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;

function earthMat(t) {
  return new THREE.ShaderMaterial({
    uniforms: { day: { value: t.day }, night: { value: t.night }, clouds: { value: t.clouds }, sun: { value: new THREE.Vector3(1, 0, 0) },
      cloudShift: { value: 0 }, nightGain: { value: 1.7 }, opacity: { value: 1 } },
    vertexShader: V,
    fragmentShader: `uniform sampler2D day, night, clouds; uniform vec3 sun; uniform float cloudShift, nightGain, opacity;
varying vec2 vUv; varying vec3 on; varying vec3 n; varying vec3 vv;
void main(){
  float d = dot(on, normalize(sun));
  float lit = smoothstep(-0.08, 0.25, d);
  float cl = texture2D(clouds, vUv + vec2(cloudShift, 0.)).r;
  vec3 c = texture2D(day, vUv).rgb * (lit * 1.15 + 0.015);
  vec3 lights = texture2D(night, vUv).rgb * nightGain * (1. - smoothstep(-0.18, 0.06, d)) * (1. - cl * 0.75);
  // soft sunlit glint on open water (the day map's ocean is dark navy)
  vec3 dc = texture2D(day, vUv).rgb; float water = (1. - smoothstep(0.02, 0.08, dc.r)) * step(dc.r + 0.06, dc.b);
  float spec = pow(max(dot(reflect(-normalize(vv), n), normalize((viewMatrix * vec4(sun, 0.)).xyz)), 0.), 24.) * water * lit * 0.35;
  gl_FragColor = vec4(c + lights + spec, opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

function cloudMat(t) {
  return new THREE.ShaderMaterial({
    uniforms: { clouds: { value: t.clouds }, sun: { value: new THREE.Vector3(1, 0, 0) }, cloudShift: { value: 0 }, opacity: { value: 1 } },
    transparent: true, depthWrite: false, vertexShader: V,
    fragmentShader: `uniform sampler2D clouds; uniform vec3 sun; uniform float cloudShift, opacity; varying vec2 vUv; varying vec3 on;
void main(){
  float a = texture2D(clouds, vUv + vec2(cloudShift, 0.)).r;
  float d = dot(on, normalize(sun)); float lit = smoothstep(-0.12, 0.3, d);
  vec3 c = mix(vec3(0.02, 0.03, 0.05), vec3(1.0), lit);
  gl_FragColor = vec4(c, a * 0.92 * opacity * (0.25 + 0.75 * smoothstep(-0.25, 0.1, d)));
  #include <colorspace_fragment>
}`,
  });
}

function atmoMat() {
  return new THREE.ShaderMaterial({
    uniforms: { sun: { value: new THREE.Vector3(1, 0, 0) }, teal: { value: TEAL.clone() }, opacity: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide, vertexShader: V,
    fragmentShader: `uniform vec3 sun, teal; uniform float opacity; varying vec3 on; varying vec3 n; varying vec3 vv;
void main(){
  float rim = pow(1. - abs(dot(n, vv)), 3.2);
  float d = dot(on, normalize(sun));
  vec3 col = mix(teal, vec3(0.45, 0.75, 1.0), smoothstep(0.0, 0.6, d) * 0.5);
  float k = rim * (0.18 + 0.95 * smoothstep(-0.3, 0.35, d));
  gl_FragColor = vec4(col * k * 1.5 * opacity, 1.);
}`,
  });
}

/** Build the globe. radius in metres (25 cm across on the page = 0.125). Returns { group, spin, setSun(v), update(dtMs), setOpacity(a), layers }. */
export function createEarth(tex, { radius = 0.125, segs = 96 } = {}) {
  for (const k of ['day', 'night']) { tex[k].colorSpace = THREE.SRGBColorSpace; tex[k].anisotropy = 8; }
  tex.clouds.wrapS = THREE.RepeatWrapping; tex.clouds.anisotropy = 4;
  const group = new THREE.Group(); group.name = 'ar06_earth';
  const tilt = new THREE.Group(); tilt.rotation.z = THREE.MathUtils.degToRad(-23.4); group.add(tilt);
  const spin = new THREE.Group(); tilt.add(spin);   // turn this about Y for the Earth's rotation; markers go in here
  const earth = new THREE.Mesh(new THREE.SphereGeometry(radius, segs, segs / 2), earthMat(tex)); earth.name = 'earth';
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.008, segs, segs / 2), cloudMat(tex)); clouds.name = 'clouds'; clouds.renderOrder = 1;
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.035, segs, segs / 2), atmoMat()); atmo.name = 'atmosphere'; atmo.renderOrder = 2;
  spin.add(earth, clouds, atmo);
  const mats = [earth.material, clouds.material, atmo.material];
  let shift = 0;
  const api = {
    group, tilt, spin, earth, clouds, atmosphere: atmo, layers: { earth, clouds, atmosphere: atmo },
    /** sun direction in WORLD space; converted into the globe's object space each frame */
    sunWorld: new THREE.Vector3(1, 0.1, 0.3).normalize(),
    cloudDriftPerSec: 0.0025,   // fraction of a turn per second: clouds keep moving even when the orbit is stopped
    update(dtMs) {
      shift = (shift + this.cloudDriftPerSec * dtMs / 1000) % 1;
      group.updateMatrixWorld(true);
      const s = this.sunWorld.clone().transformDirection(_inv.copy(earth.matrixWorld).invert());
      for (const m of mats) m.uniforms.sun.value.copy(s);
      earth.material.uniforms.cloudShift.value = shift; clouds.material.uniforms.cloudShift.value = shift;
    },
    setOpacity(a) {
      for (const m of mats) m.uniforms.opacity.value = a;
      const tr = a < 0.999; if (earth.material.transparent !== tr) { earth.material.transparent = tr; earth.material.needsUpdate = true; }
      group.visible = a > 0.002;
    },
  };
  return api;
}
