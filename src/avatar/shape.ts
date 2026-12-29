import * as THREE from 'three';
import type { Look } from './look';

interface ShapeMeta { n: number; scale: number; ioff: number; doff: number; rigid: Record<'eyeL' | 'eyeR' | 'mouth', number[]> }
interface ShapeFile {
  baseCount: number; masks: number;
  centers: Record<'eyeL' | 'eyeR' | 'mouth', number[]>;
  meshes: Record<string, { s: number; o: number[]; count: number }>;
  bind: Record<string, { k?: number; off?: number; woff?: number; rigid?: 'eyes' | 'mouth' }>;
  shapes: Record<string, ShapeMeta>;
}

/** Which shapes, and how much of each, a look needs. */
export function shapeWeights(look: Look): [string, number][] {
  const w: [string, number][] = [
    ['masculine', look.structure], ['african', look.african], ['asian', look.asian], ['older', look.age * 0.75],
    ['fuller', Math.max(0, look.build) * 0.55], ['leaner', Math.max(0, -look.build) * 0.7],
  ];
  for (const [id, v] of Object.entries(look.face)) if (v) w.push([id + (v > 0 ? '+' : '-'), Math.abs(v) * 0.8]);
  return w.filter(([, v]) => Math.abs(v) > 0.001);
}

/** Applies face and body shapes on the CPU, once per change, so they cost nothing per frame. */
export class ShapeRig {
  private rest = new Map<string, Float32Array>();
  readonly delta: Float32Array;
  constructor(private meta: ShapeFile, private bin: ArrayBuffer, private meshes: Map<string, THREE.SkinnedMesh>) {
    this.delta = new Float32Array(meta.baseCount * 3);
    for (const [name, mesh] of meshes) {
      const a = mesh.geometry.getAttribute('position');
      const out = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
      this.rest.set(name, out);
      mesh.geometry.setAttribute('position', new THREE.BufferAttribute(out.slice(), 3));
    }
  }
  baseIndex() { const b = this.meta.bind.base; return new Uint16Array(this.bin, b.off!, this.meta.meshes.base.count); }
  masks() { return new Uint8Array(this.bin, this.meta.masks, this.meta.baseCount * 4); }

  apply(look: Look) {
    const { meta, bin, delta } = this;
    const weights = shapeWeights(look);
    delta.fill(0);
    const rigid = { eyeL: [0, 0, 0, 0], eyeR: [0, 0, 0, 0], mouth: [0, 0, 0, 0] };
    for (const [name, w] of weights) {
      const s = meta.shapes[name];
      if (!s) continue;
      const idx = new Uint16Array(bin, s.ioff, s.n), d = new Int16Array(bin, s.doff, s.n * 3), k = s.scale * w;
      for (let i = 0; i < s.n; i++) { const b = idx[i] * 3; delta[b] += d[i * 3] * k; delta[b + 1] += d[i * 3 + 1] * k; delta[b + 2] += d[i * 3 + 2] * k; }
      for (const p of ['eyeL', 'eyeR', 'mouth'] as const) for (let c = 0; c < 4; c++) rigid[p][c] += s.rigid[p][c] * w;
    }
    for (const [name, mesh] of this.meshes) {
      const rest = this.rest.get(name)!, bind = meta.bind[name], { s, o } = meta.meshes[name];
      const attr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute, out = attr.array as Float32Array;
      if (bind.rigid) {
        for (let i = 0; i < rest.length; i += 3) {
          const part = bind.rigid === 'mouth' ? 'mouth' : (rest[i] - o[0]) > 0 ? 'eyeL' : 'eyeR';
          const r = rigid[part], c = meta.centers[part];
          for (let a = 0; a < 3; a++) { const p = (rest[i + a] - o[a]) / s; out[i + a] = (c[a] + r[a] + (p - c[a]) * (1 + r[3])) * s + o[a]; }
        }
      } else {
        const k = bind.k!, n = rest.length / 3, idx = new Uint16Array(bin, bind.off!, n * k);
        const w = bind.woff !== undefined ? new Uint8Array(bin, bind.woff, n * k) : null;
        for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) {
          let d = 0;
          for (let j = 0; j < k; j++) d += delta[idx[i * k + j] * 3 + a] * (w ? w[i * k + j] / 255 : 1);
          out[i * 3 + a] = rest[i * 3 + a] + d * s;
        }
      }
      attr.needsUpdate = true;
    }
    this.bodyNormals();
  }

  /** Smooth normals across texture seams by summing on the shared base mesh. */
  private bodyNormals() {
    const g = this.meshes.get('base')!.geometry, p = g.getAttribute('position').array, ix = g.index!.array, bi = this.baseIndex();
    const sum = new Float32Array(this.meta.baseCount * 3);
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const v of [ix[t], ix[t + 1], ix[t + 2]]) { const q = bi[v] * 3; sum[q] += nx; sum[q + 1] += ny; sum[q + 2] += nz; }
    }
    const n = new Float32Array(bi.length * 3);
    for (let i = 0; i < bi.length; i++) {
      const q = bi[i] * 3, l = Math.hypot(sum[q], sum[q + 1], sum[q + 2]) || 1;
      n[i * 3] = sum[q] / l; n[i * 3 + 1] = sum[q + 1] / l; n[i * 3 + 2] = sum[q + 2] / l;
    }
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  }
}
