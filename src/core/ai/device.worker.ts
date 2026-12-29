import { deleteModelAllInfoInCache, hasModelInCache, MLCEngine, prebuiltAppConfig, type AppConfig } from '@mlc-ai/web-llm';
import { CONTEXT, REVISIONS, type FromWorker, type ToWorker } from './device-models';

const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m);
/** The library's own list, with the compiled runtime served from this site instead of a third party. */
const library = new URL(import.meta.env.DEV ? '/llm/' : '../llm/', self.location.href);
const appConfig: AppConfig = { ...prebuiltAppConfig, model_list: prebuiltAppConfig.model_list.flatMap((m) => {
  const build = m.model_id.replace('-MLC', ''), rev = REVISIONS[build]; return rev ? [{ ...m, model: `${m.model}/resolve/${rev}`, model_lib: new URL(build + '.wasm', library).href }] : [];
}) };
let engine: MLCEngine | null = null, current: number | null = null; const cancelled = new Set<number>();
let queue: Promise<void> = Promise.resolve();

async function handle(m: ToWorker) {
  if (m.t === 'has') return post({ t: 'has', yes: await hasModelInCache(m.model + '-MLC', appConfig) });
  if (m.t === 'remove') { await engine?.unload(); engine = null; await deleteModelAllInfoInCache(m.model + '-MLC', appConfig); return post({ t: 'removed' }); }
  if (m.t === 'load') {
    engine = new MLCEngine({ appConfig, logLevel: 'WARN', initProgressCallback: (r) => post({ t: 'progress', value: r.progress, text: r.text }) });
    await engine.reload(m.model + '-MLC', { context_window_size: CONTEXT }); return post({ t: 'ready' });
  }
  if (m.t !== 'run') return;
  if (!engine) throw new Error('No model is loaded.');
  if (cancelled.delete(m.id)) return post({ t: 'done', id: m.id, cut: false });
  current = m.id; let cut = false;
  try {
    const out = await engine.chat.completions.create({ stream: true, messages: m.lines, max_tokens: m.max, temperature: m.schema ? 0.3 : 0.7, top_p: 0.8, extra_body: { enable_thinking: false }, ...(m.schema ? { response_format: { type: 'json_object', schema: m.schema } } : {}) });
    for await (const c of out) { const x = c.choices[0]; if (x?.delta.content) post({ t: 'text', id: m.id, s: x.delta.content }); if (x?.finish_reason === 'length') cut = true; }
    post({ t: 'done', id: m.id, cut });
  } finally { current = null; cancelled.delete(m.id); }
}
self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data; if (m.t === 'stop') { if (current === m.id) void engine?.interruptGenerate(); else cancelled.add(m.id); return; }
  queue = queue.then(() => handle(m)).catch((x: Error) => post({ t: 'fail', id: m.t === 'run' ? m.id : undefined, name: x?.name ?? '', message: String(x?.message ?? x) }));
};
