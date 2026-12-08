// AR4 Earth arc, shared by the review page (ar04_hardware_review.html) and the app (ar4.html).
// The GLB (05_3D_ASSETS/AR04_FIX/export/wys_ar04_earth_arc_v001.glb, approved 2026-12-08) is a hemisphere of an 8 m sphere centred on
// its own origin, cap axis front-up (0, .707, .707), parts `earth` + `atmosphere`. Forma has no textures, so this module:
//  - gives each vertex equirectangular UVs from its direction (pole axis up-back, so both poles and the seam lie on the cut rim),
//  - lights it with its own sun (object space: the room/AR lights must not flatten it): diffuse terminator + faint night side,
//  - draws the atmosphere as an additive blue fresnel rim that fades on the night side,
//  - rolls the Earth by scrolling longitude (one visible pass = half a turn every 40 s).
// Sun and normals are in the Earth's OBJECT space, so it works the same under the AR anchor's rotation.
import * as THREE from 'three';

export const SUN = new THREE.Vector3(-1, -0.05, 0.15).normalize();   // approved look: terminator crosses under the suit
export const PASS_MS = 40000;                                         // one visible pass (half the globe) per 40 s

export function earthUV(g) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2), d = new THREE.Vector3();
  const P = new THREE.Vector3(0, 1, -1).normalize(), E0 = new THREE.Vector3(1, 0, 0), E1 = new THREE.Vector3().crossVectors(P, E0);
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    let lon = Math.atan2(d.dot(E1), d.dot(E0)); if (lon > 1e-6) lon -= 2 * Math.PI;
    uv[2 * i] = lon / (2 * Math.PI) + 0.75; uv[2 * i + 1] = Math.asin(THREE.MathUtils.clamp(d.dot(P), -1, 1)) / Math.PI + 0.5;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

const CLIP_V = '#include <clipping_planes_pars_vertex>\n', CLIP_F = '#include <clipping_planes_pars_fragment>\n';
export function earthMaterial(map, { clippingPlanes = null } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, sun: { value: SUN.clone() }, opacity: { value: 1 } },
    clipping: !!clippingPlanes, clippingPlanes, transparent: false,
    vertexShader: CLIP_V + `varying vec2 vUv; varying vec3 n;
void main(){ vUv = uv; n = normal; vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
#include <clipping_planes_vertex>
gl_Position = projectionMatrix * mvPosition; }`,
    fragmentShader: CLIP_F + `uniform sampler2D map; uniform vec3 sun; uniform float opacity; varying vec2 vUv; varying vec3 n;
void main(){
#include <clipping_planes_fragment>
vec3 c = texture2D(map, vUv).rgb; float d = dot(normalize(n), sun); float l = smoothstep(-0.06, 0.22, d) * 1.1 + 0.02;
gl_FragColor = vec4(c * l, opacity);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
  });
}

export function atmosphereMaterial({ clippingPlanes = null } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color('#5aa0ff') }, sun: { value: SUN.clone() }, opacity: { value: 1 } },
    clipping: !!clippingPlanes, clippingPlanes, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: CLIP_V + `varying vec3 n; varying vec3 v; varying vec3 on;
void main(){ vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
#include <clipping_planes_vertex>
n = normalize(normalMatrix * normal); on = normal; v = normalize(-mvPosition.xyz); gl_Position = projectionMatrix * mvPosition; }`,
    fragmentShader: CLIP_F + `uniform vec3 c; uniform vec3 sun; uniform float opacity; varying vec3 n; varying vec3 v; varying vec3 on;
void main(){
#include <clipping_planes_fragment>
float f = pow(1. - abs(dot(n, v)), 3.) * (smoothstep(-0.35, 0.3, dot(normalize(on), sun)) * 0.9 + 0.1);
gl_FragColor = vec4(c * f * 1.4 * opacity, 1.); }`,
  });
}

/** Prepare a loaded Earth GLB scene in place. Returns { root, earth, atmosphere, setOpacity(o), roll(ms) }. */
export function setupEarth(root, map, opts = {}) {
  map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.anisotropy = 8;
  const out = { root, earth: null, atmosphere: null };
  root.traverse(o => {
    if (!o.isMesh) return;
    earthUV(o.geometry);
    const isAtmo = o.name.includes('atmo') || (o.material && o.material.name === 'atmosphere');
    o.material = isAtmo ? atmosphereMaterial(opts) : earthMaterial(map, opts);
    if (isAtmo) { o.renderOrder = 2; out.atmosphere = o; } else out.earth = o;
  });
  out.setOpacity = (a) => {
    for (const m of [out.earth, out.atmosphere]) if (m) { m.material.uniforms.opacity.value = a; m.visible = a > 0.002; }
    if (out.earth) { const tr = a < 0.999; if (out.earth.material.transparent !== tr) { out.earth.material.transparent = tr; out.earth.material.needsUpdate = true; } }
  };
  out.roll = (ms) => { map.offset.x = -(ms / PASS_MS) * 0.5; };
  return out;
}
