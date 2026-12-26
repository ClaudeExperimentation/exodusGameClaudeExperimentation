// Uniforms every hand-written shader shares, and haze that matches the sky.
import * as THREE from "three";
export const U = { time: { value: 0 }, sun: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color(0xfff1d8) }, zenith: { value: new THREE.Color(0x3f8fe0) }, horizon: { value: new THREE.Color(0xc4e8f6) }, up: { value: new THREE.Vector3(0, 1, 0) }, air: { value: 1 }, haze: { value: 0.0016 }, eye: { value: new THREE.Vector3() }, dark: { value: 0 } };
export const SKY = `uniform vec3 sun, sunColor, zenith, horizon, up; uniform float air, haze;
vec3 skyColor(vec3 d) { float h = dot(d, up), t = pow(1. - max(h, 0.), 3.2), s = max(dot(d, sun), 0.); vec3 c = mix(zenith, horizon, t); c = mix(c, horizon * .82, smoothstep(0., -.35, h)); return c + sunColor * (pow(s, 6.) * .1 + pow(s, 60.) * .16) * (.35 + .65 * t); }`;
export const shared = { sun: U.sun, sunColor: U.sunColor, zenith: U.zenith, horizon: U.horizon, up: U.up, air: U.air, haze: U.haze, time: U.time };
// Replaces three's fog, so far hills melt into the exact colour behind them.
export function hazy(m, more) {
  m.fog = false; m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRay; uniform float time;").replace("#include <project_vertex>", "#include <project_vertex>\nvRay = (inverse(viewMatrix) * mvPosition).xyz - cameraPosition;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRay; uniform float time;\n" + SKY).replace("#include <opaque_fragment>", "#include <opaque_fragment>\n{ float l = length(vRay); float k = (1. - exp(-pow(l * haze, 1.35))) * air; gl_FragColor.rgb = mix(gl_FragColor.rgb, skyColor(vRay / l), k); }"); more?.(s);
  }; m.customProgramCacheKey = () => "hazy" + (more?.key || ""); return m;
}
