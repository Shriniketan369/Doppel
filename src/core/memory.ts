import { CATEGORIES, uid, type Category, type Memory, type Message } from './types';

const STOP = new Set('a an and are as at be been but by can did do does for from had has have he her him his how i if in into is it its just like me my no not of on or our she so some than that the their them then there they this to up us was we were what when where which who will with would you your about'.split(' '));
const stem = (w: string) => w.replace(/(?:ies)$/, 'y').replace(/(?:ing|edly|ed|ly|es|s)$/, (m, i) => (i > 2 ? '' : m));
export const terms = (s: string) => (s.toLowerCase().normalize('NFKD').match(/[\p{L}\p{N}']+/gu) ?? []).filter((w) => !STOP.has(w) && w.length > 1).map(stem);

/** Ranks approved memories by BM25 on words. Pinned memories always come first. */
export function retrieve(memories: Memory[], query: string, limit = 8, budget = 3600): Memory[] {
  const pool = memories.filter((m) => m.status === 'approved');
  const docs = pool.map((m) => terms(m.text + ' ' + m.category)), q = [...new Set(terms(query))];
  const avg = docs.reduce((a, d) => a + d.length, 0) / (docs.length || 1) || 1, df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  const scored = pool.map((m, i) => {
    let s = 0; const d = docs[i];
    for (const t of q) { const f = d.filter((x) => x === t).length; if (f) s += Math.log(1 + (pool.length - df.get(t)! + 0.5) / (df.get(t)! + 0.5)) * ((f * 2.2) / (f + 1.2 * (0.25 + (0.75 * d.length) / avg))); }
    return { m, s: s * (0.6 + 0.4 * m.confidence) };
  });
  const out: Memory[] = []; let used = 0;
  const order = [...scored.filter((x) => x.m.pinned), ...scored.filter((x) => !x.m.pinned && x.s > 0).sort((a, b) => b.s - a.s)];
  for (const { m } of order) { if (out.length >= limit || used + m.text.length > budget) continue; out.push(m); used += m.text.length; }
  return out;
}

const flat = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
export const similar = (a: string, b: string) => { const x = new Set(terms(a)), y = new Set(terms(b)); if (!x.size || !y.size) return 0; let n = 0; for (const t of x) if (y.has(t)) n++; return n / Math.min(x.size, y.size); };

export const SUGGESTION_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['memories'],
  properties: { memories: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'category', 'kind', 'confidence', 'quote', 'messageId'], properties: {
    text: { type: 'string' }, category: { type: 'string', enum: [...CATEGORIES] }, kind: { type: 'string', enum: ['stated', 'inferred'] }, confidence: { type: 'number' }, quote: { type: 'string' }, messageId: { type: 'string' },
  } } } },
};

/** Keeps a suggestion only if its quote really is in a message the person wrote. */
export function checkSuggestions(raw: unknown, messages: Message[], existing: Memory[], conversationId: string): Memory[] {
  const list = (raw as { memories?: unknown })?.memories; if (!Array.isArray(list)) return [];
  const out: Memory[] = [];
  for (const x of list.slice(0, 8) as Record<string, unknown>[]) {
    if (typeof x?.text !== 'string' || typeof x.quote !== 'string') continue;
    const text = x.text.trim().slice(0, 400), quote = x.quote.trim(); if (text.length < 4 || flat(quote).length < 4) continue;
    const from = messages.find((m) => m.role === 'user' && m.id === x.messageId && flat(m.text).includes(flat(quote))) ?? messages.find((m) => m.role === 'user' && flat(m.text).includes(flat(quote)));
    if (!from) continue;
    if ([...existing, ...out].some((m) => similar(m.text, text) > 0.85)) continue;
    const kind = x.kind === 'stated' ? 'stated' : 'inferred', c = typeof x.confidence === 'number' ? Math.min(1, Math.max(0, x.confidence)) : 0.5, now = Date.now();
    out.push({ id: uid(), text, category: CATEGORIES.includes(x.category as Category) ? (x.category as Category) : 'Other', kind, confidence: kind === 'stated' ? Math.max(0.8, c) : Math.min(0.75, c), status: 'suggested', pinned: false, source: { type: 'conversation', conversationId, messageId: from.id, quote }, createdAt: now, updatedAt: now });
  }
  return out;
}
