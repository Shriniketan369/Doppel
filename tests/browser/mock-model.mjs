// TEST ONLY. A local stand-in for a model service, so tests need no key. It is never part of the app.
import { createServer } from 'node:http';
export function mockModel(port) {
  const state = { seen: [], mode: 'ok', delay: 25 };
  const s = createServer((q, r) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; if (q.method === 'OPTIONS') { r.writeHead(204, cors); return r.end(); }
    let b = ''; q.on('data', (c) => (b += c)); q.on('end', async () => {
      const j = JSON.parse(b || '{}'); state.seen.push(j); if (state.mode === '401') { r.writeHead(401, cors); return r.end('{"error":{"message":"bad key"}}'); } if (state.mode === '500') { r.writeHead(503, cors); return r.end('busy'); }
      const sys = j.messages[0].content, last = j.messages.at(-1).content; let out = `I hear you. You said "${last.slice(0, 60)}". Here is one honest thought: start small, then decide. What matters most to you in this?`;
      if (/single word: ready/.test(last)) out = 'ready';
      else if (/You propose long-term memories/.test(sys)) { const id = /Person \[id ([^\]]+)\]: ([^\n]*marathon[^\n]*)/.exec(last); out = JSON.stringify({ memories: id ? [{ text: 'You are training for a marathon in May.', category: 'Goals', kind: 'stated', confidence: 0.95, quote: 'training for a marathon in May', messageId: id[1] }, { text: 'You own a yacht.', category: 'Other', kind: 'stated', confidence: 1, quote: 'I own a yacht', messageId: id[1] }] : [] }); }
      else if (/explore a hypothetical/.test(sys)) { const id = /\[([0-9a-f]{8})\]/.exec(sys); const p = (t) => ({ title: t, soon: 'The first weeks are busy, and you notice what you miss.', later: 'After a year the routine is yours, and the choice feels ordinary.', gain: 'More room to grow.', cost: 'Distance from people you see every week.', hinge: 'Whether you make time for the people who matter.' }); out = JSON.stringify({ summary: 'Both paths can work. The move costs you closeness first and pays you back later, so the real question is what you would protect.', branches: [p('Take the job'), p('Stay where you are')], knownMemoryIds: id ? [id[1]] : [], assumptions: ['The salary covers the higher rent.', 'Your partner could move with you.'], questions: ['What would you regret not trying?', 'Who would you miss most?'] }); }
      r.writeHead(200, { ...cors, 'content-type': 'text/event-stream' });
      for (const w of out.match(/\S+\s*/g)) { if (r.destroyed) return; r.write(`data: ${JSON.stringify({ choices: [{ delta: { content: w } }] })}\n\n`); if (!/^[{]/.test(out)) await new Promise((f) => setTimeout(f, state.delay)); } r.end('data: [DONE]\n\n');
    });
  }).listen(port); return { state, close: () => s.close() };
}
