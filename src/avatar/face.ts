import * as THREE from 'three';
import type { Presence } from './Counterpart';
import type { VisemeEvent } from '../voice/visemes';

const VIS = ['PP', 'FF', 'TH', 'DD', 'kk', 'CH', 'SS', 'nn', 'RR', 'aa', 'E', 'I', 'O', 'U'];

/** Drives blinking, gaze, expression and speech shapes. All values ease, so nothing snaps. */
export class FaceAnimator {
  private slots = new Map<string, [number[], number][]>();
  private value = new Map<string, number>();
  private events: (VisemeEvent & { at: number })[] = [];
  private clock = 0;
  private nextBlink = 1.5; private blinkAt = -1;
  private nextGlance = 2; private glance = new THREE.Vector2();
  private smileTo = 0; private smileUntil = 0;
  private energy = 0;

  constructor(meshes: THREE.SkinnedMesh[]) {
    for (const m of meshes) for (const [name, i] of Object.entries(m.morphTargetDictionary ?? {})) {
      if (!this.slots.has(name)) this.slots.set(name, []);
      this.slots.get(name)!.push([m.morphTargetInfluences!, i]);
    }
  }
  queue(ev: VisemeEvent[]) {
    this.events = this.events.filter((e) => e.at < this.clock + 0.03);
    for (const e of ev) this.events.push({ ...e, at: this.clock + e.t });
  }
  hush() { this.events = []; }
  smile(a: number, s: number) { this.smileTo = a; this.smileUntil = this.clock + s; }

  private ease(name: string, target: number, rate: number, dt: number) {
    const v = this.value.get(name) ?? 0, n = v + (target - v) * Math.min(1, rate * dt);
    this.value.set(name, n); for (const [arr, i] of this.slots.get(name) ?? []) arr[i] = Math.abs(n) < 0.0005 ? 0 : n;
  }
  private both(n: string, v: number, r: number, dt: number) { this.ease(n + 'Left', v, r, dt); this.ease(n + 'Right', v, r, dt); }

  update(dt: number, t: number, presence: Presence, look: THREE.Vector2) {
    this.clock += dt;
    // Speech: neighbouring sounds overlap, as they do in a real mouth.
    const target: Record<string, number> = {}; let open = 0;
    this.events = this.events.filter((e) => e.at + e.d + 0.12 > this.clock);
    for (const e of this.events) {
      const p = (this.clock - e.at) / e.d; if (p < -0.4 || p > 1.4) continue;
      const w = Math.max(0, 1 - Math.abs(p - 0.5) / 0.9) * e.w; target[e.v] = Math.max(target[e.v] ?? 0, w);
      if ('aa E I O U'.includes(e.v)) open = Math.max(open, w);
    }
    const sum = Object.values(target).reduce((a, b) => a + b, 0), norm = sum > 1 ? 1 / sum : 1;
    for (const v of VIS) this.ease('viseme_' + v, (target[v] ?? 0) * norm * 0.68, 24, dt);
    this.energy += (open - this.energy) * Math.min(1, dt * 7);
    const talking = this.events.length > 0;

    // Blinks: quick to close, slower to open, sometimes twice.
    if (this.blinkAt < 0 && t > this.nextBlink) { this.blinkAt = t; this.nextBlink = t + (Math.random() < 0.15 ? 0.35 : 2.2 + Math.random() * 3.8); }
    let blink = 0; if (this.blinkAt >= 0) { const p = t - this.blinkAt; blink = p < 0.07 ? p / 0.07 : p < 0.1 ? 1 : 1 - (p - 0.1) / 0.14; if (p > 0.24) { this.blinkAt = -1; blink = 0; } }
    const lid = Math.max(blink, look.y > 0 ? look.y * 0.25 : 0);
    for (const s of ['eyeBlinkLeft', 'eyeBlinkRight']) this.ease(s, Math.max(0, Math.min(1, lid)), 60, dt);

    // Gaze: mostly on the person, with small natural glances.
    if (t > this.nextGlance) { this.nextGlance = t + 0.7 + Math.random() * 2.4; this.glance.set((Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.09); }
    const gx = THREE.MathUtils.clamp(look.x * 0.55 + this.glance.x, -0.8, 0.8), gy = THREE.MathUtils.clamp(look.y * 0.6 + this.glance.y, -0.7, 0.7);
    this.ease('eyeLookOutLeft', Math.max(0, gx), 26, dt); this.ease('eyeLookInRight', Math.max(0, gx), 26, dt);
    this.ease('eyeLookInLeft', Math.max(0, -gx), 26, dt); this.ease('eyeLookOutRight', Math.max(0, -gx), 26, dt);
    this.both('eyeLookDown', Math.max(0, gy), 26, dt); this.both('eyeLookUp', Math.max(0, -gy), 26, dt);

    // Expression.
    const smile = (this.clock < this.smileUntil ? this.smileTo : 0) + (presence === 'listening' ? 0.12 : presence === 'thinking' ? 0 : 0.09);
    this.both('mouthSmile', smile * (talking ? 0.6 : 1), 4, dt); this.both('cheekSquint', smile * 0.5, 4, dt); this.both('eyeSquint', smile * 0.25 + (presence === 'thinking' ? 0.16 : 0), 4, dt);
    this.ease('browInnerUp', (presence === 'listening' ? 0.16 : 0.03) + this.energy * 0.14 + Math.max(0, Math.sin(t * 0.7)) * 0.03, 5, dt);
    this.both('browOuterUp', this.energy * 0.1 + (presence === 'listening' ? 0.08 : 0), 5, dt); this.both('browDown', presence === 'thinking' ? 0.24 : 0, 4, dt);
    this.both('mouthPress', presence === 'thinking' ? 0.14 : 0, 4, dt);
    return this.energy;
  }
}
