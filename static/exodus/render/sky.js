// The sky, the stars, and the other planets hanging in it.
import * as THREE from "three";
import { dist, norm, sub } from "../sim/vec.js";
import { Globe } from "./ground.js";
import { SKY, shared, U } from "./light.js";
import { RNG } from "../sim/rng.js";

export class Sky {
  constructor(scene) {
    this.dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { ...shared }, vertexShader: "varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position * 10., 1.); }",
      fragmentShader: `varying vec3 d; uniform float time; ${SKY}
        float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); } float n(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h(i), h(i + vec3(1, 0, 0)), f.x), mix(h(i + vec3(0, 1, 0)), h(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h(i + vec3(0, 0, 1)), h(i + vec3(1, 0, 1)), f.x), mix(h(i + vec3(0, 1, 1)), h(i + vec3(1)), f.x), f.y), f.z); }
        float f(vec3 p) { return n(p) * .5 + n(p * 2.1) * .27 + n(p * 4.3) * .15 + n(p * 8.7) * .08; }
        void main() { vec3 v = normalize(d); float a = f(v * 2.3 + 4.), b = f(v * 3.1 - 9.); vec3 space = vec3(.004, .006, .014) + vec3(.42, .03, .07) * pow(smoothstep(.4, .9, a), 1.6) * .55 + vec3(.02, .13, .42) * pow(smoothstep(.42, .9, b), 1.6) * .6; space *= .55 + .9 * f(v * 7. + 2.); vec3 dust = space;
          space += vec3(1., .98, .93) * (smoothstep(.9992, 1., dot(v, sun)) * 9. + pow(max(dot(v, sun), 0.), 90.) * .5 + pow(max(dot(v, sun), 0.), 9.) * .07);
          vec3 c = skyColor(v); float s = dot(v, sun); c += sunColor * (smoothstep(.9994, .9997, s) * 9. + pow(max(s, 0.), 700.) * .5); float up1 = dot(v, up);
          if (up1 > .01) { vec3 q = v / (up1 + .16); vec3 w = q - up * dot(q, up); float cl = f(w * 1.5 + time * .006 + 20.); cl = smoothstep(.46, .8, cl) * smoothstep(.02, .3, up1); c += dust * .8 * smoothstep(.0, .35, up1); c = mix(c, horizon * .5 + zenith * .4, cl * .55); }
          gl_FragColor = vec4(mix(space, c, air), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
    const r = new RNG(9), p = [], c = [], n = 3200; for (let k = 0; k < n; k++) { const d = norm([r.gauss(), r.gauss(), r.gauss()]); p.push(...d); const w = r.next(), b = 0.3 + r.next() ** 3 * 1.2; c.push(b * (w < 0.2 ? 1 : 0.85), b * 0.9, b * (w > 0.75 ? 1.15 : 0.85)); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); this.stars = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: false, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { air: U.air, sky: U.dark }, vertexShader: "attribute vec3 color; varying vec3 c; void main() { c = color; gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position * 10., 1.); gl_PointSize = 1.6 + color.g * 2.2; }", fragmentShader: "varying vec3 c; uniform float air, sky; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(c * (1. - smoothstep(.3, 1., r)) * (1. - air * .35), 1.); }" })); this.stars.frustumCulled = false; this.stars.renderOrder = -9; scene.add(this.stars);
    this.group = new THREE.Group(); scene.add(this.group); this.bodies = new Map(); this.shell = new THREE.IcosahedronGeometry(1, 12);
  }
  dress(p, globe) { // air and rings
    const g = new THREE.Group(); g.add(globe.mesh); globe.mesh.renderOrder = -2;
    if (!p.bare) { const air = new THREE.Mesh(this.shell, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, uniforms: { sun: U.sun, c: { value: new THREE.Color(p.sky[1]).lerp(new THREE.Color(p.sky[0]), 0.55) }, fade: { value: 1 }, R: { value: p.R } }, vertexShader: "varying vec3 r, o; void main() { vec4 w = modelMatrix * vec4(position, 1.); r = w.xyz - cameraPosition; o = modelMatrix[3].xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }", fragmentShader: "varying vec3 r, o; uniform vec3 sun, c; uniform float fade, R; void main() { vec3 d = normalize(r); float t = dot(o, d); vec3 q = d * t - o; float b = length(q) / R; float k = pow(clamp(1. - (b - 1.) / .2, 0., 1.), 3.2) * (.12 + .88 * smoothstep(-.35, .5, dot(q / (b * R), sun))); gl_FragColor = vec4(c * k * fade * .95, 1.); \n#include <colorspace_fragment>\n }" })); air.scale.setScalar(p.R * 1.24); air.renderOrder = -1; g.add(air); g.userData.air = air.material; }
    if (p.ring) { const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 2.3, 96, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { air: U.air, c: { value: new THREE.Color(p.ring.color).lerp(new THREE.Color(0xffffff), 0.35) } }, vertexShader: "varying vec2 q; void main() { q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "varying vec2 q; uniform vec3 c; uniform float air; void main() { float r = length(q), a = .5 + .28 * sin(r * 61.) + .22 * sin(r * 23. + 1.); a *= smoothstep(1.45, 1.52, r) * smoothstep(2.3, 2.2, r) * (1. - .8 * smoothstep(.03, .0, abs(r - 1.93))); gl_FragColor = vec4(c, a * mix(.75, .3, air)); \n#include <colorspace_fragment>\n }" })); ring.scale.setScalar(p.R); ring.rotation.set(1.57 + p.ring.tilt, 0, p.ring.turn, "ZXY"); ring.renderOrder = 4; g.add(ring); g.userData.ring = ring; } g.userData.globe = globe; return g;
  }
  // `here` is the planet whose own detailed ground is on show.
  update(near, here, origin) {
    const keep = new Set(); let made = false; for (const { q, d } of near) { if (d > 30000) continue; keep.add(q.id); if (!this.bodies.has(q.id)) { if (made && !this.fast) continue; made = true; const g = (this.making ||= new Map()).get(q.id) || new Globe(q); this.making.set(q.id, g); let ok = g.next(); while (this.fast && !ok) ok = g.next(); if (!ok) continue; this.making.delete(q.id); const b = this.dress(q, g); this.bodies.set(q.id, b); this.group.add(b); } }
    for (const [id, b] of this.bodies) if (!keep.has(id)) { b.userData.globe.dispose(); b.removeFromParent(); this.bodies.delete(id); } else { const q = near.find((n) => n.q.id === id).q; b.position.set(...sub(q.at, origin)); b.userData.globe.mesh.visible = q !== here; if (b.userData.air) { b.userData.air.uniforms.fade.value = q === here ? 1 - U.air.value : 1 - U.air.value * 0.85; } }
  }
}
