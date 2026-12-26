// Fighters on screen. Clips are driven by the simulation's frame counters, so
// a punch lands on the exact frame that it hits.
import * as THREE from "three";
import { loadCharacter } from "./assets.js";
import { MOVES } from "../sim/data.js";
import { animateBody, buildBody } from "./automaton.js";
import { forge, rigGuardian } from "./forge.js";

const human = { idle: "Idle", walk: "Walking", run: "Running", light: "Punch", heavy: "Punch", air: "Punch", jump: "Jump", dead: "Death", strike: 0.42 };
export const LOOKS = {
  exile: { file: "RobotExpressive.glb", height: 1.85, clips: human, tint: 0xffffff, glow: 0xffc36b },
  scout: { file: "Enemy_Trilobite.gltf", height: 2.1, clips: { idle: "Idle", walk: "Walk", run: "Run", light: "Attack", heavy: "AttackAuto", hit: "Hit", dead: "TurnOff", strike: 0.4 }, glow: 0x9fd67a },
  sentinel: { file: "Enemy_EyeDrone.gltf", height: 1.45, hover: 0.35, clips: { idle: "Idle", walk: "Look", light: "Attack", heavy: "Charging", jump: "BackFlip", hit: "Hit", strike: 0.45 }, glow: 0x7fb4ff },
  overseer: { file: "Enemy_QuadShell.gltf", height: 1.6, clips: { idle: "Idle", walk: "Walk", run: "Run", light: "Attack", heavy: "Charge", hit: "Hit", dead: "TurnOff", strike: 0.45 }, glow: 0xc79bff },
  arbiter: { body: "arbiter", height: 2.55, clips: {}, glow: 0xffb35c },
  revenant: { body: "revenant", height: 1.95, clips: {}, glow: 0xff5a48 },
  echo: { file: "RobotExpressive.glb", height: 1.85, clips: human, mirror: true, glow: 0xffe9b0 },
  chorus: { body: "chorus", height: 2.5, hover: 0.14, choir: true, clips: {}, glow: 0xff7ac8 },
  husk: { body: "husk", height: 1.85, clips: {}, glow: 0xff9a3c }
};

export class Actor {
  constructor(look, model, clips) {
    this.look = look; this.root = new THREE.Group(); this.pose = new THREE.Group(); this.root.add(this.pose);
    this.model = model;
    // A cloned skeleton has no world matrices until this runs, so without it
    // the measured height is zero.
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3());
    const scale = look.height / size.y;
    model.scale.multiplyScalar(scale);
    model.position.y -= box.min.y * scale - (look.hover || 0);
    this.pose.add(model);
    this.materials = [];
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
      const fix = (m) => {
        const c = m.clone();
        if (look.mirror) { c.color.set(0xd8d2c4); c.map = null; c.metalness = 1; c.roughness = 0.12; }
        else if (look.tint) c.color.multiply(new THREE.Color(look.tint));
        c.envMapIntensity = look.mirror ? 1.6 : 1;
        c.userData = { ...m.userData };
        if (c.emissive && !c.userData.eye) this.materials.push({ m: c, base: c.emissive.clone(), power: c.emissiveIntensity });
        return c;
      };
      o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
    });
    this.parts = [];
    if (look.choir) this.buildChoir();
    this.mixer = new THREE.AnimationMixer(model);
    this.clips = Object.fromEntries(clips.map((c) => [c.name, c]));
    this.current = null; this.yaw = null; this.flash = 0; this.lean = 0; this.squash = 1; this.time = Math.random() * 9; this.talk = 0;
  }
  // Generated foes bring a genome. Guardians keep their body and get new plating.
  static async create(id, foe = null) {
    if (foe?.look.torso) { const f = forge(foe.look), h = new THREE.Box3().setFromObject(f.model).getSize(new THREE.Vector3()).y, a = new Actor({ height: h * foe.look.scale, hover: foe.look.legs === "hover" ? 0.18 : 0, clips: {}, glow: foe.look.eye }, f.model, []); a.joints = f.joints; a.parts = f.parts; return a; }
    const a = await Actor.plain(id); if (foe?.guardian) a.parts = rigGuardian(a.pose, a.look.height, a.look.glow, foe.look.rig); return a;
  }
  static async plain(id) {
    const look = LOOKS[id];
    if (look.body) { const { model, joints } = buildBody(look.body), a = new Actor(look, model, []); a.joints = joints; return a; }
    const { model, clips } = await loadCharacter(look.file);
    return new Actor(look, model, clips);
  }
  // The Chorus wears a slow halo of lights, one for each few hundred bodies.
  buildChoir() {
    const g = new THREE.SphereGeometry(0.035, 8, 6), m = new THREE.MeshBasicMaterial({ color: 0xff9bd2 });
    m.color.multiplyScalar(2.5);
    this.halo = new THREE.InstancedMesh(g, m, 70); this.halo.frustumCulled = false; this.root.add(this.halo);
  }
  play(name, { once = false, fade = 0.12, speed = 1 } = {}) {
    const clip = this.clips[name] || this.clips[this.look.clips.idle];
    if (!clip) return null;
    const action = this.mixer.clipAction(clip);
    if (this.current !== action) {
      action.reset(); action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); action.clampWhenFinished = once; action.enabled = true;
      action.play();
      if (this.current) this.current.crossFadeTo(action, fade, false);
      this.current = action;
    }
    action.timeScale = speed; action.paused = false;
    return action;
  }
  hit(power = 1) { this.flash = Math.max(this.flash, power); }
  update(f, x, y, dt, frozen) {
    this.time += dt;
    this.root.position.set(x, y, 0);
    const targetYaw = f.facing > 0 ? Math.PI / 2 : -Math.PI / 2;
    if (this.yaw === null) this.yaw = targetYaw;
    this.yaw += (targetYaw - this.yaw) * (1 - Math.exp(-18 * dt));
    this.root.rotation.y = this.yaw;
    const c = this.look.clips, step = frozen ? 0 : dt;
    let lean = 0, squash = 1, roll = 0, sink = 0, flip = 1;
    if (f.state === "attack") {
      const m = MOVES[f.move] || MOVES.L1, heavy = m.heavy || m.grab || m.special || f.move === "R";
      const action = this.play(heavy ? c.heavy : m.air ? c.air || c.light : c.light, { once: true, fade: 0.04 });
      const s = c.strike, p = f.t < m.su ? s * (f.t / m.su) : Math.min(0.98, s + (1 - s) * ((f.t - m.su) / (m.ac + m.rc)));
      if (action) { action.paused = true; action.time = p * action.getClip().duration; }
      const wind = f.t < m.su ? f.t / m.su : Math.max(0, 1 - (f.t - m.su) / (m.ac + m.rc * 0.6));
      if (f.move === "H") lean = f.t < m.su ? -0.32 * wind : 0.42 * wind;
      else if (f.move === "R") { lean = -0.4 * wind; sink = f.t < m.su ? 0.18 * wind : -0.1 * wind; }
      else if (f.move === "G") lean = 0.35 * wind;
      else if (f.move === "AH") lean = 0.7 * wind;
      else lean = 0.16 * wind;
      if (f.move === "L2" || f.move === "A") flip = -1;
      if (f.move === "blink") squash = Math.max(0.05, 1 - wind);
    } else if (f.state === "dead" || f.state === "down") {
      if (c.dead) this.play(c.dead, { once: true });
      else { this.play(c.idle); roll = this.joints ? 0 : 1.2; }
      if (f.state === "down" && f.dur - f.t < 12) this.play(c.idle);
    } else if (f.state === "hitstun" || f.state === "stagger" || f.state === "broken") {
      const k = Math.max(0, 1 - f.t / 26);
      this.play(c.hit || c.idle, { once: !!c.hit, fade: 0.05 });
      lean = f.y > 0 ? -0.9 : -0.42 * k - 0.1;
      if (f.state === "broken") roll = Math.sin(this.time * 7) * 0.12;
    } else if (f.state === "block" || f.state === "blockstun") {
      this.play(c.block || c.idle, { once: !!c.block });
      lean = -0.08 - (f.state === "blockstun" ? 0.14 : 0); squash = 0.94;
    } else if (f.state === "dash") {
      this.play(c.run || c.walk, { speed: 2.2 });
      lean = f.dashDir === f.facing ? 0.55 : -0.4;
    } else if (f.y > 0) this.play(c.jump || c.idle, { once: true });
    else if (f.walking) { this.play(c.walk, { speed: f.walking > 0 ? 1.7 : -1.4 }); lean = 0.08 * f.walking; }
    else this.play(this.talk > 0 && this.clips.Yes ? "Yes" : c.idle);
    this.talk = Math.max(0, this.talk - dt);
    const k = 1 - Math.exp(-22 * dt);
    this.lean += (lean - this.lean) * k; this.squash += (squash - this.squash) * k;
    this.pose.rotation.x = this.lean; this.pose.rotation.z += (roll - this.pose.rotation.z) * k;
    this.pose.scale.set(flip * (1 + (1 - this.squash) * 0.3), this.squash, 1);
    this.pose.position.y = -sink + (this.look.hover ? Math.sin(this.time * 2.1) * 0.05 : 0);
    if (frozen && f.state === "hitstun") this.root.position.x += Math.sin(this.time * 130) * 0.045;
    if (this.joints) { this.lean *= 0.6; flip = 1; this.pose.scale.x = Math.abs(this.pose.scale.x); animateBody(this, f, this.time, dt, frozen); }
    this.mixer.update(step);
    this.flash = Math.max(0, this.flash - dt * 5.5);
    const over = f.overT > 0 ? 0.35 + 0.2 * Math.sin(this.time * 14) : 0;
    for (const e of this.materials) {
      e.m.emissive.copy(e.base).lerp(new THREE.Color(this.flash > 0.02 ? 0xffffff : this.look.glow), Math.min(1, this.flash * 0.55 + over));
      e.m.emissiveIntensity = e.power + this.flash * 0.25 + over * 0.3;
    }
    if (this.halo) {
      const o = new THREE.Object3D();
      for (let n = 0; n < 70; n++) {
        const a = n * 2.39996 + this.time * (0.25 + (n % 5) * 0.05), r = 0.85 + (n % 7) * 0.11, h = 1.4 + Math.sin(a * 1.3 + n) * 0.75;
        o.position.set(Math.cos(a) * r, h, Math.sin(a) * r); o.scale.setScalar(f.state === "dead" ? 0.3 : 0.7 + 0.5 * Math.sin(this.time * 3 + n)); o.updateMatrix(); this.halo.setMatrixAt(n, o.matrix);
      }
      this.halo.instanceMatrix.needsUpdate = true;
    }
  }
  // Walking about in the open, facing any way.
  roam(p, yaw, speed, dt, air = 0) {
    const f = this.walker ||= { state: "free", t: 0, dur: 0, y: 0, vx: 0, facing: 1, overT: 0, walking: 0, move: "" }; f.y = air; f.vx = speed; f.walking = speed > 0.4 ? 1 : speed < -0.4 ? -1 : 0; f.state = this.down ? "dead" : speed > 7.5 && !air ? "run" : "free";
    if (f.state === "run") { f.state = "free"; const c = this.look.clips; if (c.run) { const walk = c.walk; this.look = { ...this.look, clips: { ...c, walk: c.run } }; this.update(f, 0, 0, dt, false); this.look = { ...this.look, clips: { ...c, walk } }; } else this.update(f, 0, 0, dt * 1.3, false); if (!this.down) this.pose.rotation.x = Math.max(this.pose.rotation.x, 0.14); } else this.update(f, 0, 0, dt, false);
    this.root.position.set(p.x, p.y, p.z); this.root.rotation.y = this.yaw = yaw;
  }
  dispose() { this.root.removeFromParent(); this.mixer.stopAllAction(); for (const e of this.materials) e.m.dispose(); this.model.traverse((o) => { if (o.isMesh && !this.look.file) o.geometry.dispose(); }); }
}
