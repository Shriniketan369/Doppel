import { useSyncExternalStore } from 'react';
import type { AiSettings } from '../types';
import { buildFor, CONTEXT, DEVICE_MODELS, fit, REMINDER, withoutThinking, type FromWorker, type ToWorker } from './device-models';
import { ModelError, parseJson, type ModelProvider, type ModelRequest } from './provider';

export interface DeviceState { phase: 'idle' | 'loading' | 'ready'; model: string; progress: number; mb: number; downloading: boolean }
const IDLE: DeviceState = { phase: 'idle', model: '', progress: 0, mb: 0, downloading: false };
type Msg<T extends FromWorker['t']> = Extract<FromWorker, { t: T }>;

/** Can this browser run a model, and does the chip support the compact 16-bit form? */
export async function deviceSupport(): Promise<{ ok: boolean; f16: boolean; why?: string }> {
  const no = (why: string) => ({ ok: false, f16: false, why });
  if (!('gpu' in navigator)) return no('This browser cannot run a model on its own. Use a current version of Chrome, Edge or Safari on a computer.');
  try {
    const a = await (navigator as unknown as { gpu: { requestAdapter(o: object): Promise<{ features: Set<string> } | null> } }).gpu.requestAdapter({ powerPreference: 'high-performance' });
    return a ? { ok: true, f16: a.features.has('shader-f16') } : no('This browser could not reach a graphics chip, which the free model needs. Check that hardware acceleration is on in the browser settings.');
  } catch { return no('This browser could not start the graphics chip, which the free model needs.'); }
}

/** Runs one language model in a background worker. Nothing that is said leaves the computer. */
class Device {
  state = IDLE;
  private subs = new Set<() => void>(); private worker: Worker | null = null; private listeners = new Set<(m: FromWorker) => void>(); private loading: Promise<void> | null = null; private ids = 0; private turn = 0;
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  private set(p: Partial<DeviceState>) { this.state = { ...this.state, ...p }; this.subs.forEach((f) => f()); }
  private post(m: ToWorker) { this.start().postMessage(m); }
  private start() {
    if (this.worker) return this.worker;
    const w = (this.worker = new Worker(new URL('./device.worker.ts', import.meta.url), { type: 'module' })), tell = (m: FromWorker) => { for (const f of [...this.listeners]) f(m); };
    w.onmessage = (e: MessageEvent<FromWorker>) => tell(e.data); w.onerror = (e) => { e.preventDefault(); tell({ t: 'fail', name: 'WorkerError', message: e.message ?? '' }); }; return w;
  }
  private wait<T extends FromWorker['t']>(t: T, onOther?: (m: FromWorker) => void): Promise<Msg<T>> {
    return new Promise((ok, no) => { const f = (m: FromWorker) => { if (m.t === t) { this.listeners.delete(f); ok(m as Msg<T>); } else if (m.t === 'fail' && m.id === undefined) { this.listeners.delete(f); no(explain(m)); } else onOther?.(m); }; this.listeners.add(f); });
  }
  private async build(model: string) { const s = await deviceSupport(); if (!s.ok) throw new ModelError('model', s.why!); return buildFor(model, s.f16); }

  /** Loads a model. Only an explicit choice may download; waking up never starts a large download by itself. */
  load(model: string, mayDownload: boolean): Promise<void> {
    if (this.state.model === model && this.state.phase === 'ready') return Promise.resolve();
    if (this.state.model === model && this.loading) return this.loading;
    this.release(); this.set({ phase: 'loading', model, progress: 0, mb: 0, downloading: false });
    const turn = ++this.turn, still = () => { if (turn !== this.turn) throw explain({ t: 'fail', name: 'Released', message: '' }); };
    const run = (async () => {
      const build = await this.build(model); still(); const has = this.wait('has'); this.post({ t: 'has', model: build }); const cached = (await has).yes; still();
      if (!cached && !mayDownload) throw new ModelError('model', 'The free model is not stored in this browser any more. Download it again under Library, Model.');
      if (!cached) {
        const e = await navigator.storage?.estimate?.().catch(() => null), room = e?.quota ? e.quota - (e.usage ?? 0) : Infinity; still();
        if (room < (DEVICE_MODELS.find((m) => m.id === model)?.size ?? 1.1) * 1e9) throw new ModelError('other', FULL);
        this.set({ downloading: true }); await navigator.storage?.persist?.().catch(() => false); still();
      }
      const ready = this.wait('ready', (m) => { if (m.t === 'progress') this.set({ progress: Math.max(this.state.progress, m.value), mb: +(/(\d+)MB/.exec(m.text)?.[1] ?? this.state.mb) }); });
      this.post({ t: 'load', model: build }); await ready; this.set({ phase: 'ready', progress: 1, downloading: false });
    })();
    const mine = (this.loading = run.catch((e) => { if (this.loading === mine) this.release(); throw e; }).finally(() => { if (this.loading === mine) this.loading = null; }));
    return mine;
  }
  /** Frees the graphics memory, and with it any conversation text the model still holds. Also cancels a download; finished parts are kept. */
  release() { const l = [...this.listeners]; this.turn++; this.worker?.terminate(); this.worker = null; this.loading = null; this.listeners.clear(); this.set(IDLE); for (const f of l) f({ t: 'fail', name: 'Released', message: '' }); }
  async remove(model: string) { const build = await this.build(model); this.release(); const done = this.wait('removed'); this.post({ t: 'remove', model: build }); await done; this.release(); }

  async run(model: string, req: ModelRequest, max: number, onText: (s: string) => void, schema?: string) {
    await this.load(model, false);
    // About 3.3 characters per token in English. Other text needs more tokens, so a refusal for length tries again with less.
    for (let chars = (CONTEXT - max - 96) * 3.3, tries = 0; ; chars *= 0.6, tries++) {
      try { return await this.once(fit(req, Math.floor(chars)), max, onText, req.signal, schema); } catch (e) { if (tries < 3 && e instanceof ModelError && e.kind === 'format' && e.message === TOO_LONG) continue; if (e instanceof ModelError && e.message !== TOO_LONG) this.release(); /* start afresh next time */ throw e; }
    }
  }
  private once(lines: ReturnType<typeof fit>, max: number, onText: (s: string) => void, signal: AbortSignal | undefined, schema?: string) {
    const id = ++this.ids, aborted = () => new DOMException('Stopped', 'AbortError'); if (signal?.aborted) return Promise.reject(aborted());
    return new Promise<void>((ok, no) => {
      const stop = () => { this.worker?.postMessage({ t: 'stop', id } satisfies ToWorker); };
      const end = () => { this.listeners.delete(f); signal?.removeEventListener('abort', stop); };
      const f = (m: FromWorker) => {
        if (m.t === 'text' && m.id === id && !signal?.aborted) onText(m.s);
        else if (m.t === 'done' && m.id === id) { end(); if (signal?.aborted) no(aborted()); else ok(); }
        else if (m.t === 'fail' && (m.id === id || m.id === undefined)) { end(); no(signal?.aborted ? aborted() : explain(m)); }
      };
      this.listeners.add(f); signal?.addEventListener('abort', stop); this.post({ t: 'run', id, lines, max, schema });
    });
  }
}
const FULL = 'This browser has too little room to store the model. Free some disk space, or leave the private window if you are using one, then try again.';
const TOO_LONG = 'This conversation is too long for the free model. Start a new one.';
function explain(m: Msg<'fail'>): ModelError {
  const t = m.name + ' ' + m.message;
  if (m.name === 'Released') return new ModelError('other', 'The free model was stopped.');
  if (/ContextWindow|context window/i.test(t)) return new ModelError('format', TOO_LONG);
  if (/quota/i.test(t)) return new ModelError('other', FULL);
  if (/fetch|network|cache\.add|Cache/i.test(t)) return new ModelError('network', 'The download was interrupted. Finished parts are kept, so you can try again.');
  if (/device.*lost|OperationError|external Instance|DeviceLost|out of memory|allocat|OOM/i.test(t)) return new ModelError('busy', 'Your graphics chip ran out of memory. Close other tabs, or choose the lighter model under Library, Model.');
  return new ModelError('other', `The free model stopped unexpectedly. ${m.message.slice(0, 160)}`.trim());
}
export const device = new Device();
export const useDevice = () => useSyncExternalStore(device.subscribe, () => device.state);
export const suggestedModel = () => (((navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8) > 8 ? DEVICE_MODELS[0].id : DEVICE_MODELS[1].id);

export class DeviceProvider implements ModelProvider {
  constructor(private s: AiSettings) {}
  async stream(req: ModelRequest, onText: (s: string) => void) { const t = withoutThinking(onText); await device.run(this.s.model, { ...req, changing: `${req.changing}\n\n${REMINDER}` }, Math.min(req.maxTokens ?? 700, 700), t.push); t.end(); }
  async json(req: ModelRequest, schema: Record<string, unknown>) { let t = ''; await device.run(this.s.model, req, 1500, (s) => { t += s; }, JSON.stringify(req.smallSchema ?? schema)); return parseJson(t); }
}
