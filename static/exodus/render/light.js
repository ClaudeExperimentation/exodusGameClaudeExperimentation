// Uniforms every hand-written shader shares, and haze that matches the sky.
import * as THREE from "three";
export const U = { time: { value: 0 }, sun: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color(0xfff1d8) }, zenith: { value: new THREE.Color(0x3f8fe0) }, horizon: { value: new THREE.Color(0xc4e8f6) }, up: { value: new THREE.Vector3(0, 1, 0) }, air: { value: 1 }, haze: { value: 0.0016 }, eye: { value: new THREE.Vector3() }, dark: { value: 0 } };
export const SKY = `uniform vec3 sun, sunColor, zenith, horizon, up; uniform float air, haze;
vec3 skyColor(vec3 d) { float h = dot(d, up), t = pow(1. - max(h, 0.), 3.2), s = max(dot(d, sun), 0.); vec3 c = mix(zenith, horizon, t); c = mix(c, horizon * .82, smoothstep(0., -.35, h)); return c + sunColor * (pow(s, 5.) * .07 + pow(s, 50.) * .1) * (.35 + .65 * t); }`;
// Reads a surface from three sides, so it needs no seams or coordinates. Gives
// how the surface tilts (in the thing's own space) and how light the stone is.
export const BUMP = `
vec4 tri(sampler2D t, vec3 p, vec3 n) { vec3 w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z + 1e-4; vec3 a = texture2D(t, p.yz).rgb, b = texture2D(t, p.zx).rgb, c = texture2D(t, p.xy).rgb; vec2 x = (a.rg * 2. - 1.) * w.x, y = (b.rg * 2. - 1.) * w.y, z = (c.rg * 2. - 1.) * w.z; return vec4(z.x + y.y, x.x + z.y, y.x + x.y, a.b * w.x + b.b * w.y + c.b * w.z); }`;
export const shared = { sun: U.sun, sunColor: U.sunColor, zenith: U.zenith, horizon: U.horizon, up: U.up, air: U.air, haze: U.haze, time: U.time };
// Sharp glints on tiny bumps would sparkle, so no surface is a perfect mirror.
const calm = (s, k) => { s.fragmentShader = s.fragmentShader.replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.roughness = max(material.roughness, .09);").replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>\n#if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)\nradiance *= ${k.toFixed(3)};\n#endif`); };
// envMapIntensity does nothing for a scene-wide reflection, so it is applied here.
const clean = (more, k) => { const f = (s) => { more?.(s); calm(s, k); }; f.key = (more?.key || "") + "calm" + k; return f; };
// Replaces three's fog, so far hills melt into the exact colour behind them.
export function hazy(m, more) {
  m.fog = false; if (m.isMeshStandardMaterial) more = clean(more, m.envMapIntensity); m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRay; uniform float time;").replace("#include <project_vertex>", "#include <project_vertex>\nvRay = (inverse(viewMatrix) * mvPosition).xyz - cameraPosition;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRay; uniform float time;\n" + SKY).replace("#include <opaque_fragment>", "#include <opaque_fragment>\n{ float l = length(vRay); float k = (1. - exp(-pow(l * haze, 1.35))) * air; gl_FragColor.rgb = mix(gl_FragColor.rgb, skyColor(vRay / l), k); }"); more?.(s);
  }; m.customProgramCacheKey = () => "hazy" + (more?.key || ""); return m;
}
