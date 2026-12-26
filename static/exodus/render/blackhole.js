// The Maw. Each pixel's light ray is integrated backward through curved space.
// For a non-spinning hole of Schwarzschild radius 1 a photon's path obeys
// a = -1.5 h^2 x / r^5, where h is its conserved angular momentum. The disc
// uses the Shakura-Sunyaev temperature profile, T ~ r^(-3/4) (1 - sqrt(r0/r))^(1/4),
// with gravitational redshift and relativistic beaming.
// The story's hole spins. This picture leaves out frame dragging.
import * as THREE from "three";

const fragment = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec3 eye; uniform mat3 basis; uniform float aspect, fov, time, exposure, pano; uniform int steps;
const float INNER = 2.6, OUTER = 11.0;
float hash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float s = 0., a = .5; for (int k = 0; k < 4; k++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
vec3 blackbody(float t) { // t in kelvin, fitted for 1000-20000 K
  t /= 100.; vec3 c;
  c.r = t <= 66. ? 1. : clamp(1.2929 * pow(t - 60., -.1332), 0., 1.);
  c.g = t <= 66. ? clamp(.39008 * log(t) - .63184, 0., 1.) : clamp(1.12989 * pow(t - 60., -.07551), 0., 1.);
  c.b = t >= 66. ? 1. : (t <= 19. ? 0. : clamp(.5432 * log(t - 10.) - 1.19625, 0., 1.));
  return c * c;
}
vec3 sky(vec3 d) {
  vec3 col = vec3(0.);
  for (int l = 0; l < 2; l++) {
    float s = l == 0 ? 90. : 190.; vec3 p = d * s, i = floor(p); float h = hash(i + float(l) * 17.);
    if (h > .965) {
      vec3 c = i + .5 + (vec3(hash(i + 3.), hash(i + 5.), hash(i + 9.)) - .5) * .6;
      float b = exp(-dot(p - c, p - c) * 34.) * pow((h - .965) / .035, 3.) * 7.;
      col += b * blackbody(3000. + 12000. * hash(i + 11.));
    }
  }
  float n = fbm(d * 2.6 + 3.), band = exp(-pow(dot(d, normalize(vec3(.35, .85, -.25))) * 2.6, 2.));
  col += band * n * n * mix(vec3(.05, .07, .17), vec3(.24, .09, .15), fbm(d * 4. + 9.)) * 1.1;
  return col + vec3(.10, .03, .16) * pow(fbm(d * 1.7 - 4.), 3.);
}
vec4 disc(vec3 p, vec3 dir) {
  float r = length(p.xz);
  if (r < INNER || r > OUTER) return vec4(0.);
  float w = 1.6 / pow(r, 1.5), turn = atan(p.z, p.x);
  // Two phases cross-faded, so differential rotation never winds up for ever.
  float a = 0., cyc = 26.;
  for (int k = 0; k < 2; k++) {
    float ph = fract(time / cyc + .5 * float(k)), an = turn + w * (ph - .5) * cyc;
    vec3 q = vec3(cos(an) * r * .8, sin(an) * r * .8, r * 2.6);
    a += fbm(q * vec3(.55, .55, 1.)) * (1. - abs(2. * ph - 1.));
  }
  float temp = pow(INNER / r, .75) * pow(max(0., 1. - sqrt(INNER * .92 / r)), .25);
  vec3 v = normalize(vec3(-p.z, 0., p.x)) * sqrt(.5 / max(r - 1., .4));
  float gamma = 1. / sqrt(max(.05, 1. - dot(v, v)));
  float g = sqrt(max(.02, 1. - 1. / r)) / (gamma * (1. + dot(v, dir)));
  vec3 c = blackbody(clamp(9200. * temp * g, 1000., 20000.));
  float edge = smoothstep(INNER, INNER + .5, r) * (1. - smoothstep(OUTER * .5, OUTER, r));
  float dens = edge * smoothstep(.2, .75, a);
  return vec4(c * pow(g, 3.) * temp * temp * 9. * (.25 + 1.5 * a * a) * edge, clamp(dens * .92, 0., 1.));
}
void main() {
  vec2 uv = (vUv * 2. - 1.) * vec2(aspect, 1.) * tan(fov * .5);
  vec3 look = vec3(uv, -1.);
  // For the dome over the Drift, the picture is laid out by compass and height.
  if (pano > .5) { float az = (vUv.x - .5) * 6.2831853, el = vUv.y * 1.8207963 - .25; look = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)); }
  vec3 d = normalize(basis * look), p = eye, v = d, col = vec3(0.);
  float alpha = 1., h2 = dot(cross(p, v), cross(p, v)); bool swallowed = false;
  float far = length(eye) + 14.;
  for (int k = 0; k < 220; k++) {
    if (k >= steps) break;
    float r2 = dot(p, p), r = sqrt(r2);
    if (r < 1.) { swallowed = true; break; }
    if (r > far && dot(p, v) > 0.) break;
    float dt = clamp((r - .9) * .16, .03, 1.6);
    if (abs(p.y) < 1. && r < OUTER + 1.) dt = min(dt, max(.06, abs(p.y) * .6 + .08));
    vec3 q = p + v * dt * .5, mid = v - 1.5 * h2 * p / (r2 * r2 * r) * dt * .5;
    float m2 = dot(q, q);
    vec3 n = p + mid * dt; v -= 1.5 * h2 * q / (m2 * m2 * sqrt(m2)) * dt;
    if (p.y * n.y < 0.) {
      vec4 s = disc(mix(p, n, p.y / (p.y - n.y)), normalize(v));
      col += alpha * s.rgb; alpha *= 1. - s.a;
      if (alpha < .03) break;
    }
    p = n;
  }
  if (!swallowed) col += alpha * sky(normalize(v));
  gl_FragColor = vec4(col * exposure, 1.);
}`;

export class BlackHole {
  constructor(steps = 140) {
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        eye: { value: new THREE.Vector3(0, 3, 24) }, basis: { value: new THREE.Matrix3() }, aspect: { value: 2 },
        fov: { value: 0.9 }, time: { value: 0 }, exposure: { value: 1 }, pano: { value: 0 }, steps: { value: steps }
      },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }",
      fragmentShader: fragment, depthWrite: false, depthTest: false
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false; this.quad.renderOrder = -10;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.camera = new THREE.PerspectiveCamera();
  }
  look(eye, target, roll = 0, fov = 0.9) {
    this.camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    this.camera.position.copy(eye); this.camera.lookAt(target); this.camera.updateMatrixWorld();
    this.material.uniforms.eye.value.copy(eye);
    this.material.uniforms.basis.value.setFromMatrix4(this.camera.matrixWorld);
    this.material.uniforms.fov.value = fov;
  }
  render(renderer, target, aspect, time) {
    this.material.uniforms.aspect.value = aspect; this.material.uniforms.time.value = time;
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(target); renderer.render(this.scene, this.camera); renderer.setRenderTarget(old);
  }
}
