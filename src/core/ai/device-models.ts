import type { ModelRequest } from './provider';

/** Models that run inside the browser. `size` is the download in GB. */
export const DEVICE_MODELS = [
  { id: 'Qwen3.5-4B', name: 'Fuller', note: 'Better conversation. 2.4 GB download. For a computer with 16 GB of memory or more.', size: 2.4 },
  { id: 'Qwen3.5-2B', name: 'Lighter', note: 'Quicker, with simpler answers. 1.1 GB download. For a computer with 8 GB.', size: 1.1 },
] as const;
export const CONTEXT = 4096;
/** Turns the choice into a build this graphics chip can run. Chips without 16-bit support get the smaller model in 32-bit form. */
export const buildFor = (id: string, f16: boolean) => (f16 ? `${id}-q4f16_1` : 'Qwen3.5-2B-q4f32_1');

/** Exact published versions, so the files cannot change without a change here. */
export const REVISIONS: Record<string, string> = {
  'Qwen3.5-4B-q4f16_1': '44b42469f9e192814bfd90440e3b377d89ba7a13', 'Qwen3.5-2B-q4f16_1': 'dd74e9c8a20c4546df85c844103bff87b6dcacad', 'Qwen3.5-2B-q4f32_1': 'd835e5c41aa56174d915e8a3940cde599d3f5a30',
};

/** Small models follow a short reminder next to the conversation better than the long rules above it. */
export const REMINDER = 'Reply to the last message directly, in two to four plain sentences. Everything in the profile and memories is about the person you are talking to, so say "you" and "your" for it, and state it plainly. Give your own view when asked what you think. Use the profile and memories only where they matter. Do not repeat what you already said, and do not end with a question unless you need the answer.';
export type ChatLine = { role: 'system' | 'user' | 'assistant'; content: string };
export type ToWorker = { t: 'has' | 'load' | 'remove'; model: string } | { t: 'run'; id: number; lines: ChatLine[]; max: number; schema?: string } | { t: 'stop'; id: number };
export type FromWorker = { t: 'has'; yes: boolean } | { t: 'progress'; value: number; text: string } | { t: 'ready' } | { t: 'removed' } | { t: 'text'; id: number; s: string } | { t: 'done'; id: number; cut: boolean } | { t: 'fail'; id?: number; name: string; message: string };

const PROFILE_END = '\n</profile>';
/** Fits a request into a small context window: a long profile is shortened first, then older messages are left out. */
export function fit(req: Pick<ModelRequest, 'stable' | 'changing' | 'messages'>, chars: number): ChatLine[] {
  const cap = Math.floor(chars * 0.55); let stable = req.stable;
  if (stable.length > cap) stable = stable.endsWith(PROFILE_END) ? stable.slice(0, cap - PROFILE_END.length) + PROFILE_END : stable.slice(0, cap);
  const changing = req.changing.length > chars * 0.25 ? req.changing.slice(0, Math.floor(chars * 0.25)) : req.changing;
  let left = chars - stable.length - changing.length; const out: ChatLine[] = [];
  for (let i = req.messages.length - 1; i >= 0; i--) {
    const m = req.messages[i];
    if (m.content.length > left) { if (!out.length) out.unshift({ role: m.role, content: m.content.slice(-Math.max(200, left)) }); break; }
    out.unshift({ ...m }); left -= m.content.length;
  }
  while (out.length > 1 && out[0].role !== 'user') out.shift();
  return [{ role: 'system', content: [stable, changing].filter(Boolean).join('\n\n') }, ...out];
}

/** Removes a hidden-reasoning block if the model writes one anyway, while text is still arriving. */
export function withoutThinking(onText: (s: string) => void) {
  let held = '', state: 'start' | 'inside' | 'open' = 'start', begun = false;
  const emit = (s: string) => { const x = begun ? s : s.replace(/^\s+/, ''); if (x) { begun = true; onText(x); } };
  return {
    push(s: string) {
      if (state === 'open') return emit(s);
      held += s;
      if (state === 'start') { const h = held.trimStart(); if (h.startsWith('<think>')) state = 'inside'; else if ('<think>'.startsWith(h)) return; else { state = 'open'; emit(held); held = ''; return; } }
      const e = held.indexOf('</think>'); if (e >= 0) { state = 'open'; emit(held.slice(e + 8)); held = ''; }
    },
    end() { if (state === 'start') emit(held); },
  };
}
