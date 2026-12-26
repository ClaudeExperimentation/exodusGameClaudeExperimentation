// Soft shadows where things meet: a small picture of how enclosed each point
// is, worked out from depth alone, then smoothed when it is laid over.
import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
export class Shade {
  constructor() {
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { depth: { value: null }, inv: { value: new THREE.Matrix4() }, size: { value: new THREE.Vector2() }, scale: { value: 1 } }, vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: `varying vec2 v; uniform sampler2D depth; uniform mat4 inv; uniform vec2 size; uniform float scale;
      // Points are read at the middle of a pixel, or flat ground comes out striped.
      vec3 at(vec2 u) { vec2 f = vec2(textureSize(depth, 0)); u = (floor(u * f - .001) + .5) / f; vec4 p = inv * vec4(vec3(u, texture2D(depth, u).r) * 2. - 1., 1.); return p.xyz / p.w; }
      void main() { vec3 p = at(v); float z = -p.z; if (z > 90.) { gl_FragColor = vec4(1., z, 0., 1.); return; } vec2 e = 1. / size; vec3 r = at(v + vec2(e.x, 0.)) - p, l = p - at(v - vec2(e.x, 0.)), t = at(v + vec2(0., e.y)) - p, b = p - at(v - vec2(0., e.y)); vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
        vec2 g = mod(floor(gl_FragCoord.xy), 4.); float a = (g.x + g.y * 4.) * .3927, dark = 0.; float reach = 1.15, wide = min(reach * scale / z, .16); for (int k = 0; k < 12; k++) { float f = (float(k) + .5) / 12., w = a + float(k) * 2.4; vec3 q = at(v + vec2(cos(w) * size.y / size.x, sin(w)) * wide * f) - p; float m = length(q); dark += max(dot(q / m, n) - .12, 0.) * smoothstep(reach * 1.6, reach * .4, m); }
        gl_FragColor = vec4(mix(clamp(1. - dark / 12. * 2.7, 0., 1.), 1., smoothstep(45., 90., z)), z, 0., 1.); }` }));
  }
  size(w, h) { this.target.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); }
  render(r, depth, camera) { const u = this.quad.material.uniforms; u.depth.value = depth; u.inv.value.copy(camera.projectionMatrixInverse); u.size.value.set(this.target.width, this.target.height); u.scale.value = camera.projectionMatrix.elements[5] * 0.5; r.setRenderTarget(this.target); this.quad.render(r); return this.target.texture; }
}
