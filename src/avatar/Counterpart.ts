import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Look } from './look';
import { ShapeRig } from './shape';
import { clothMaterial, cropMaterial, eyeMaterial, hairMaterial, holoDepthMaterial, holoMaterial, mouthMaterial, plainMaterial, shared, skinMaterial } from './materials';
import { FaceAnimator } from './face';
import type { VisemeEvent } from '../voice/visemes';
import { buildSet } from './set';

export type Mode = 'realistic' | 'holographic';
export type Presence = 'idle' | 'listening' | 'thinking' | 'speaking';
export interface Framing { /** share of the width covered on the right and at the bottom, 0..1 */ right: number; bottom: number; top?: number; close?: boolean }

const SWEEP_LOW = 0.85, SWEEP_HIGH = 1.95;
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);

/**
 * Renders the digital counterpart. It knows nothing about conversations or memory:
 * the rest of the app only sets a look, a mode, a presence and mouth movements.
 */
export class Counterpart {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(24, 1, 0.1, 30);
  private figure = new THREE.Group();
  private real: THREE.Object3D[] = [];
  private holo: THREE.Object3D[] = [];
  private shape!: ShapeRig;
  private face!: FaceAnimator;
  private bones = new Map<string, { bone: THREE.Bone; rest: THREE.Quaternion; parentWorld: THREE.Quaternion }>();
  private skin!: ReturnType<typeof skinMaterial>;
  private eyes!: ReturnType<typeof eyeMaterial>;
  private cloth!: ReturnType<typeof clothMaterial>;
  private hairColor = { value: new THREE.Color() };
  private browMat!: THREE.MeshPhysicalMaterial;
  private tail = { value: 1 };
  private hairMeshes: THREE.Object3D[] = [];
  private crop: { mesh: THREE.SkinnedMesh; src: Uint32Array; shell: Float32Array } | null = null;
  private cropMeshes: THREE.Object3D[] = [];
  private set = buildSet();
  private lights: { light: THREE.Light; real: number; holo: number; realColor: THREE.Color; holoColor: THREE.Color }[] = [];
  private raf = 0;
  private last = 0;
  private time = 0;
  private sweep = 0;
  private sweepTarget = 0;
  private pointer = new THREE.Vector2();
  private look2 = new THREE.Vector2();
  private framing: Framing = { right: 0, bottom: 0 };
  private frame = { right: 0, bottom: 0, top: 0, close: 0 };
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private slow = 0;
  private dpr = Math.min(devicePixelRatio || 1, 2);
  private visible = true;
  private observer: ResizeObserver;
  private disposed = false;
  presence: Presence = 'idle';
  onLost?: () => void;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setPixelRatio(this.dpr);
    this.scene.add(this.figure, this.set.group);
    this.buildLights();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement ?? canvas);
    this.resize();
    addEventListener('pointermove', this.onPointer, { passive: true });
    document.addEventListener('visibilitychange', this.onVisibility);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
  }

  private onPointer = (e: PointerEvent) => { if (e.pointerType !== 'touch') this.pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1); };
  private onVisibility = () => { this.visible = !document.hidden; this.last = 0; };
  private onContextLost = (e: Event) => { e.preventDefault(); if (!this.disposed) this.onLost?.(); };

  private buildLights() {
    const add = (light: THREE.Light, real: number, holo: number, holoColor = '#5fd4ff') => {
      this.lights.push({ light, real, holo, realColor: light.color.clone(), holoColor: new THREE.Color(holoColor) });
      this.scene.add(light);
    };
    const key = new THREE.DirectionalLight('#ffeadb');
    key.position.set(-1.1, 2.45, 1.7); key.target.position.set(0, 1.55, 0);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.004;
    Object.assign(key.shadow.camera, { left: -0.5, right: 0.5, top: 0.45, bottom: -0.55, near: 0.5, far: 4 });
    this.scene.add(key.target);
    add(key, 1.95, 2.3);
    const fill = new THREE.DirectionalLight('#7fa6d8'); fill.position.set(2, 1.5, 1.6); add(fill, 0.34, 0.6);
    const rimL = new THREE.DirectionalLight('#36c6ff'); rimL.position.set(-1.8, 2, -1.6); add(rimL, 2.4, 1.2);
    const rimR = new THREE.DirectionalLight('#7a63ff'); rimR.position.set(1.7, 1.9, -1.9); add(rimR, 1.7, 1.2, '#8a6dff');
    // Soft panels, baked once into an environment map for reflections in the eyes and on skin.
    const env = new THREE.Scene(); env.background = new THREE.Color('#05080f');
    const panel = (c: string, i: number, w: number, h: number, p: [number, number, number]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
      m.position.set(...p); m.lookAt(0, 0, 0); env.add(m);
    };
    panel('#fff1e4', 9, 2.4, 3, [-3, 2.6, 4]); panel('#86b6ff', 2.2, 2, 4, [4.5, 0.6, 2.5]);
    panel('#35c8ff', 5, 1, 5, [-4, 1, -3.5]); panel('#7a5cff', 5, 1, 5, [4, 1, -3.5]); panel('#223352', 1.1, 12, 12, [0, -5, 0]); panel('#8fa8cc', 0.7, 8, 8, [0, 6, 0]);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(env, 0.03).texture; pm.dispose();
    this.scene.environmentIntensity = 0.5;
  }

  async load(onProgress?: (share: number) => void) {
    const base = import.meta.env.BASE_URL + 'avatar/';
    const parts = [0, 0]; const report = () => onProgress?.(Math.min(1, parts[0] * 0.75 + parts[1] * 0.25));
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const [gltf, meta, bin] = await Promise.all([
      fetchBytes(base + 'counterpart.glb', (s) => { parts[0] = s; report(); }).then((b) => loader.parseAsync(b, base)),
      fetch(base + 'shapes.json').then((r) => { if (!r.ok) throw new Error('shapes.json ' + r.status); return r.json(); }),
      fetchBytes(base + 'shapes.bin', (s) => { parts[1] = s; report(); }),
    ]);
    if (this.disposed) return;
    this.figure.add(gltf.scene);
    gltf.scene.updateMatrixWorld(true);
    const meshes = new Map<string, THREE.SkinnedMesh>();
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh) {
        const name = Object.keys(meta.meshes).find((n) => (n === 'base' ? mesh.name === 'Human' : mesh.name.includes(NODE_OF[n])));
        if (name) meshes.set(name, mesh);
        mesh.frustumCulled = false;
      }
      if ((o as THREE.Bone).isBone) {
        const pw = new THREE.Quaternion(); o.parent!.getWorldQuaternion(pw);
        this.bones.set(o.name, { bone: o as THREE.Bone, rest: o.quaternion.clone(), parentWorld: pw });
      }
    });
    for (const n of Object.keys(meta.meshes)) if (!meshes.has(n)) throw new Error('Character part missing: ' + n);
    this.shape = new ShapeRig(meta, bin, meshes);
    this.dress(meshes);
    this.face = new FaceAnimator([...meshes.values()]);
    for (const [n, s] of [['LeftArm', -1], ['RightArm', 1]] as const) { this.turn(n, Z, s * 0.62); this.bones.get(n)!.rest.copy(this.bones.get(n)!.bone.quaternion); }
  }

  private dress(meshes: Map<string, THREE.SkinnedMesh>) {
    const mapOf = (n: string) => { const t = (meshes.get(n)!.material as THREE.MeshStandardMaterial).map; if (t) t.anisotropy = 8; return t; };
    this.skin = skinMaterial(mapOf('base')); this.eyes = eyeMaterial(mapOf('high-poly')); this.cloth = clothMaterial();
    const hair = hairMaterial(mapOf('ponytail01'), this.hairColor, this.tail);
    this.browMat = plainMaterial({ roughness: 0.75, specularIntensity: 0.2, side: THREE.DoubleSide }, 'brow');
    const lash = plainMaterial({ color: '#0c0806', roughness: 0.6, side: THREE.DoubleSide }, 'lash');
    const teeth = mouthMaterial(mapOf('teeth_base'), '#f3e6d6', 0.5);
    const tongue = mouthMaterial(mapOf('tongue01'), '#c08078', 0);

    const body = meshes.get('base')!, bi = this.shape.baseIndex(), masks = this.shape.masks();
    const am = new Uint8Array(bi.length * 4);
    for (let i = 0; i < bi.length; i++) for (let c = 0; c < 4; c++) am[i * 4 + c] = masks[bi[i] * 4 + c];
    body.geometry.setAttribute('aMask', new THREE.BufferAttribute(am, 4, true));
    this.flagTail(meshes.get('ponytail01')!);

    const kinds: [string, THREE.Material, Parameters<typeof holoMaterial>[1]][] = [
      ['base', this.skin.material, 'skin'], ['female_casualsuit01', this.cloth.material, 'cloth'], ['high-poly', this.eyes.material, 'eye'],
      ['mind_eyebrows_02', this.browMat, 'other'], ['mind_eyelashes_02', lash, 'other'], ['ponytail01', hair, 'hair'], ['teeth_base', teeth, 'other'], ['tongue01', tongue, 'other'],
    ];
    for (const [name, mat, kind] of kinds) {
      const mesh = meshes.get(name)!; mesh.material = mat;
      mesh.castShadow = !['mind_eyebrows_02', 'mind_eyelashes_02', 'high-poly', 'tongue01', 'teeth_base'].includes(name); mesh.receiveShadow = true;
      const all = this.addHolo(mesh, kind);
      if (name === 'ponytail01') this.hairMeshes.push(mesh, ...all);
    }
    this.buildCrop(body, bi, masks);
  }

  private addHolo(mesh: THREE.SkinnedMesh, kind: Parameters<typeof holoMaterial>[1]) {
    const src = mesh.material as THREE.MeshPhysicalMaterial;
    const twin = (mat: THREE.Material, order: number) => {
      const t = new THREE.SkinnedMesh(mesh.geometry, mat);
      t.bind(mesh.skeleton, mesh.bindMatrix); t.position.copy(mesh.position); t.quaternion.copy(mesh.quaternion); t.scale.copy(mesh.scale);
      t.morphTargetInfluences = mesh.morphTargetInfluences; t.morphTargetDictionary = mesh.morphTargetDictionary;
      t.renderOrder = order; t.frustumCulled = false; t.visible = false; mesh.parent!.add(t); this.holo.push(t); return t;
    };
    this.real.push(mesh);
    return [twin(holoDepthMaterial(src, kind === 'crop' ? this.skin.material.map : null), 1), twin(holoMaterial(src, kind, this.tail, this.skin.material.map), 2)];
  }

  private flagTail(hair: THREE.SkinnedMesh) {
    const g = hair.geometry, si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), n = si.count;
    const tails = hair.skeleton.bones.map((b) => /^Ponytail[123]/.test(b.name));
    const parent = Array.from({ length: n }, (_, i) => i), find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const ix = g.index!.array; for (let t = 0; t < ix.length; t += 3) { parent[find(ix[t])] = find(ix[t + 1]); parent[find(ix[t + 2])] = find(ix[t + 1]); }
    const sum = new Map<number, [number, number]>();
    for (let i = 0; i < n; i++) { let w = 0; for (let k = 0; k < 4; k++) if (tails[si.getComponent(i, k)]) w += sw.getComponent(i, k); const r = find(i), s = sum.get(r) ?? [0, 0]; s[0] += w; s[1]++; sum.set(r, s); }
    const f = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const s = sum.get(find(i))!; f[i * 4] = s[0] / s[1] > 0.5 ? 255 : 0; }
    g.setAttribute('aMask', new THREE.BufferAttribute(f, 4, true));
  }

  /** Cropped hair: a stack of thin shells grown from the scalp area of the body mesh. */
  private buildCrop(body: THREE.SkinnedMesh, bi: Uint16Array, masks: Uint8Array) {
    const g = body.geometry, ix = g.index!.array, SHELLS = 14, tris: number[] = [];
    for (let t = 0; t < ix.length; t += 3) if ([0, 1, 2].every((k) => masks[bi[ix[t + k]] * 4] > 8)) tris.push(ix[t], ix[t + 1], ix[t + 2]);
    const used = [...new Set(tris)], local = new Map(used.map((v, i) => [v, i])), n = used.length;
    const src = new Uint32Array(n * SHELLS), shell = new Float32Array(n * SHELLS), index = new Uint32Array(tris.length * SHELLS);
    const uv = new Float32Array(n * SHELLS * 2), si = new Uint16Array(n * SHELLS * 4), sw = new Float32Array(n * SHELLS * 4), mk = new Uint8Array(n * SHELLS * 4);
    const gu = g.getAttribute('uv'), gi = g.getAttribute('skinIndex'), gw = g.getAttribute('skinWeight');
    for (let s = 0; s < SHELLS; s++) {
      for (let i = 0; i < n; i++) {
        const o = s * n + i, v = used[i]; src[o] = v; shell[o] = s / (SHELLS - 1);
        uv[o * 2] = gu.getX(v); uv[o * 2 + 1] = gu.getY(v);
        for (let k = 0; k < 4; k++) { si[o * 4 + k] = gi.getComponent(v, k); sw[o * 4 + k] = gw.getComponent(v, k); }
        mk[o * 4] = masks[bi[v] * 4]; mk[o * 4 + 1] = shell[o] * 255;
      }
      for (let t = 0; t < tris.length; t++) index[s * tris.length + t] = s * n + local.get(tris[t])!;
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(src.length * 3), 3)); cg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(src.length * 3), 3));
    cg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); cg.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); cg.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    cg.setAttribute('aMask', new THREE.BufferAttribute(mk, 4, true)); cg.setIndex(new THREE.BufferAttribute(index, 1));
    const mesh = new THREE.SkinnedMesh(cg, cropMaterial(this.hairColor, (body.material as THREE.MeshPhysicalMaterial).map));
    mesh.bind(body.skeleton, body.bindMatrix); mesh.frustumCulled = false; mesh.receiveShadow = true; body.parent!.add(mesh);
    this.crop = { mesh, src, shell };
    this.cropMeshes = [mesh, ...this.addHolo(mesh, 'crop')];
  }

  private growCrop(length: number, scale: number) {
    if (!this.crop) return;
    const { mesh, src, shell } = this.crop, body = this.real[0] as THREE.SkinnedMesh;
    const p = body.geometry.getAttribute('position'), n = body.geometry.getAttribute('normal');
    const op = mesh.geometry.getAttribute('position') as THREE.BufferAttribute, on = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const dens = mesh.geometry.getAttribute('aMask');
    // Short at the sides, longer on top.
    let top = -Infinity; for (const v of src) top = Math.max(top, p.getY(v));
    for (let i = 0; i < src.length; i++) {
      const v = src[i], rise = THREE.MathUtils.smoothstep(p.getY(v), top - 0.125, top - 0.03);
      const h = shell[i] * Math.max(0.003, length * (0.16 + 0.84 * rise) * (0.35 + 0.65 * dens.getX(i))) / scale;
      const nx = n.getX(v), ny = n.getY(v), nz = n.getZ(v), lean = shell[i] * 0.55; // strands lie back and down
      op.setXYZ(i, p.getX(v) + nx * h, p.getY(v) + ny * h - lean * h * 0.25, p.getZ(v) + nz * h - lean * h * 0.5); on.setXYZ(i, nx, ny, nz);
    }
    op.needsUpdate = on.needsUpdate = true;
  }

  setLook(l: Look) {
    if (!this.shape) return;
    this.shape.apply(l);
    this.skin.u.uSkin.value.set(l.skin); this.skin.u.uHair.value.set(l.hair); this.skin.u.uBeard.value = Math.min(1, l.beard * 1.35); this.skin.u.uAge.value = l.age;
    this.skin.u.uScalp.value = l.hairStyle === 'shaved' ? 1 : l.hairStyle === 'crop' || l.hairStyle === 'buzz' ? 0 : 0.1;
    this.hairColor.value.set(l.hair); this.browMat.color.set(l.hair).multiplyScalar(0.6).lerp(new THREE.Color(l.skin).multiplyScalar(0.35), 0.3);
    this.eyes.u.uIris.value.set(l.eyes).multiplyScalar(0.85); this.cloth.u.uCloth.value.set(l.outfit);
    this.tail.value = l.hairStyle === 'ponytail' ? 1 : 0;
    const long = l.hairStyle === 'ponytail' || l.hairStyle === 'slick', short = l.hairStyle === 'crop' || l.hairStyle === 'buzz';
    this.hairMeshes.forEach((m) => { m.userData.off = !long; }); this.cropMeshes.forEach((m) => { m.userData.off = !short; });
    if (short) this.growCrop(l.hairStyle === 'crop' ? 0.017 : 0.0035, this.quantScale());
    this.applyVisibility();
  }
  private quantScale() { return 1 / 0.9244902; }

  setMode(mode: Mode, animate = true) {
    this.sweepTarget = mode === 'holographic' ? 1 : 0;
    if (!animate || this.reduced.matches) this.sweep = this.sweepTarget;
    this.applyVisibility();
  }
  setFraming(f: Framing, instant = false) { this.framing = f; if (instant) this.frame = { right: f.right, bottom: f.bottom, top: f.top ?? 0, close: f.close ? 1 : 0 }; }
  setPresence(p: Presence) { this.presence = p; }
  mouth(events: VisemeEvent[]) { this.face?.queue(events); }
  hush() { this.face?.hush(); }
  smile(amount: number, seconds: number) { this.face?.smile(amount, seconds); }

  private applyVisibility() {
    const real = this.sweep < 1, holo = this.sweep > 0 || this.sweepTarget > 0;
    this.real.forEach((m) => { m.visible = real && !m.userData.off; }); this.holo.forEach((m) => { m.visible = holo && !m.userData.off; });
  }

  start() { if (!this.raf) this.raf = requestAnimationFrame(this.tick); }

  pause() { cancelAnimationFrame(this.raf); this.raf = 0; this.last = 0; }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    if (!this.visible) return;
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60; this.last = now;
    this.adapt(raw); this.update(Math.min(raw, 0.05)); this.renderer.render(this.scene, this.camera);
  };

  /** Lowers the resolution when frames take too long, so motion stays smooth on weak devices. */
  private adapt(dt: number) {
    this.slow = this.slow * 0.97 + (dt > 0.027 ? 0.03 : 0);
    if (this.slow > 0.6 && this.dpr > 0.75) { this.dpr = Math.max(0.75, this.dpr * 0.8); this.slow = 0; this.renderer.setPixelRatio(this.dpr); this.resize(); }
  }

  private update(dt: number) {
    const t = (this.time += dt), calm = this.reduced.matches ? 0.25 : 1;
    if (this.sweep !== this.sweepTarget) {
      const d = this.sweepTarget - this.sweep; this.sweep = Math.abs(d) < 0.004 ? this.sweepTarget : this.sweep + Math.sign(d) * Math.min(Math.abs(d), dt / 1.5);
      this.applyVisibility();
    }
    shared.uSweep.value = this.sweep === 0 ? 0 : SWEEP_LOW + (SWEEP_HIGH - SWEEP_LOW) * this.sweep;
    shared.uTime.value = t; shared.uFlicker.value = 1 - calm * 0.05 * Math.max(0, Math.sin(t * 1.7) * Math.sin(t * 11.3));
    for (const l of this.lights) { l.light.intensity = THREE.MathUtils.lerp(l.real, l.holo, this.sweep); l.light.color.lerpColors(l.realColor, l.holoColor, this.sweep); }
    this.set.update(t, this.sweep, calm);

    // Attention follows the person's pointer a little, and drifts when thinking.
    const n = (a: number, b: number) => Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.3) * 0.4;
    let tx = this.pointer.x * 0.35, ty = this.pointer.y * 0.2;
    if (this.presence === 'thinking') { tx = 0.35 + n(0.5, 0.31) * 0.12; ty = -0.32; }
    this.look2.x += (tx - this.look2.x) * Math.min(1, dt * 3.2); this.look2.y += (ty - this.look2.y) * Math.min(1, dt * 3.2);
    if (this.face) {
      const beat = this.face.update(dt, t, this.presence, this.look2);
      const nod = this.presence === 'listening' ? Math.max(0, Math.sin(t * 0.9)) ** 12 * 0.05 : 0, breath = Math.sin(t * 1.35);
      const yaw = this.look2.x * 0.32 + n(0.33, 0.71) * 0.022 * calm, pitch = this.look2.y * 0.22 + n(0.41, 0.97) * 0.014 * calm + nod + beat * 0.035;
      const roll = n(0.27, 0.53) * 0.016 * calm + (this.presence === 'listening' ? 0.035 : 0);
      this.pose('Neck', yaw * 0.4, pitch * 0.4, roll * 0.5); this.pose('Head', yaw * 0.6, pitch * 0.6, roll * 0.5);
      this.pose('Spine2', yaw * 0.06, -breath * 0.007 * calm, 0); this.pose('LeftShoulder', 0, 0, breath * 0.008 * calm); this.pose('RightShoulder', 0, 0, -breath * 0.008 * calm);
    }
    this.placeCamera(dt, t, calm);
  }

  private turn(name: string, axis: THREE.Vector3, angle: number) {
    const b = this.bones.get(name); if (!b) return;
    const q = new THREE.Quaternion().setFromAxisAngle(axis, angle), inv = b.parentWorld.clone().invert();
    b.bone.quaternion.copy(inv.multiply(q).multiply(b.parentWorld).multiply(b.rest));
  }
  private q1 = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private q3 = new THREE.Quaternion();
  private pose(name: string, yaw: number, pitch: number, roll: number) {
    const b = this.bones.get(name); if (!b) return;
    this.q1.setFromAxisAngle(Y, yaw).multiply(this.q2.setFromAxisAngle(X, pitch)).multiply(this.q2.setFromAxisAngle(Z, roll));
    b.bone.quaternion.copy(this.q3.copy(b.parentWorld).invert().multiply(this.q1).multiply(b.parentWorld).multiply(b.rest));
  }

  private placeCamera(dt: number, t: number, calm: number) {
    const k = this.reduced.matches ? 1 : Math.min(1, dt * 3.4), f = this.frame;
    f.right += (this.framing.right - f.right) * k; f.bottom += (this.framing.bottom - f.bottom) * k; f.top += ((this.framing.top ?? 0) - f.top) * k; f.close += ((this.framing.close ? 1 : 0) - f.close) * k;
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1, freeW = w * (1 - f.right), freeH = h * (1 - f.bottom - f.top);
    // Frame head and shoulders inside the free area, whatever its shape.
    const tall = THREE.MathUtils.lerp(0.54, 0.4, f.close), wide = THREE.MathUtils.lerp(0.4, 0.3, f.close);
    const need = Math.max(tall * (h / freeH), (wide / (freeW / freeH)) * (h / freeH));
    const dist = need / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    const cy = THREE.MathUtils.lerp(1.6, 1.64, f.close);
    const px = this.pointer.x * 0.05 * calm + Math.sin(t * 0.13) * 0.02 * calm;
    this.camera.position.set(Math.sin(px) * dist, cy + 0.015 - this.pointer.y * 0.02 * calm, Math.cos(px) * dist); this.camera.lookAt(0, cy, 0.03);
    this.camera.setViewOffset(w, h, (w * f.right) / 2, (h * (f.bottom - f.top)) / 2, w, h);
  }

  private resize() {
    const el = this.canvas.parentElement ?? this.canvas, w = el.clientWidth || 1, h = el.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.observer.disconnect();
    removeEventListener('pointermove', this.onPointer); document.removeEventListener('visibilitychange', this.onVisibility);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mt = m.material; (Array.isArray(mt) ? mt : mt ? [mt] : []).forEach((x) => x.dispose()); });
    this.scene.environment?.dispose(); this.renderer.dispose();
  }
}

const NODE_OF: Record<string, string> = {
  female_casualsuit01: 'casualsuit', 'high-poly': 'high-poly', mind_eyebrows_02: 'eyebrows', mind_eyelashes_02: 'eyelashes',
  ponytail01: 'ponytail', teeth_base: 'teeth', tongue01: 'tongue',
};

async function fetchBytes(url: string, onShare: (s: number) => void) {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`Could not load ${url.split('/').pop()} (${r.status})`);
  const total = Number(r.headers.get('content-length')) || 0, chunks: Uint8Array[] = []; let got = 0;
  for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; if (total) onShare(Math.min(1, got / total)); }
  const out = new Uint8Array(got); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  onShare(1); return out.buffer;
}
