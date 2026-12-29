import type { AiSettings } from '../types';
import { fromStatus, ModelError, offline, parseJson, type ModelProvider, type ModelRequest } from './provider';

/** Any service or local program that offers the OpenAI-style chat completions interface. */
export class CompatibleProvider implements ModelProvider {
  constructor(private s: AiSettings) {}
  private async send(req: ModelRequest, extra: string, onText: (c: string) => void) {
    let r: Response;
    try {
      r = await fetch(this.s.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST', signal: req.signal, headers: { 'content-type': 'application/json', ...(this.s.key ? { authorization: 'Bearer ' + this.s.key } : {}) },
        body: JSON.stringify({ model: this.s.model, stream: true, messages: [{ role: 'system', content: req.stable + '\n\n' + req.changing + extra }, ...req.messages] }),
      });
    } catch (e) { if (req.signal?.aborted) throw e; throw offline(); }
    if (!r.ok || !r.body) throw fromStatus(r.status, await r.text().catch(() => ''));
    const rd = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '', got = false;
    try {
      for (;;) {
        const { done, value } = await rd.read(); buf += done ? '\n' : value; const lines = buf.split('\n'); buf = lines.pop()!;
        for (const l of lines) {
          if (!l.startsWith('data:')) continue; const d = l.slice(5).trim(); if (!d || d === '[DONE]') continue;
          let j: { error?: { message?: string }; choices?: { delta?: { content?: string }; finish_reason?: string }[] }; try { j = JSON.parse(d); } catch { continue; }
          if (j.error) throw fromStatus(500, j.error.message);
          const c = j.choices?.[0]; if (c?.delta?.content) { got = true; onText(c.delta.content); }
          if (c?.finish_reason === 'content_filter') throw new ModelError('refused', 'The model declined to answer that. Try putting it another way.');
        }
        if (done) break;
      }
    } catch (e) { if (e instanceof ModelError || req.signal?.aborted) throw e; throw offline(); }
    if (!got) throw new ModelError('format', 'The model sent an empty answer. Try again.');
  }
  stream(req: ModelRequest, onText: (c: string) => void) { return this.send(req, '', onText); }
  async json(req: ModelRequest, schema: Record<string, unknown>) {
    let t = ''; await this.send(req, '\n\nReply with one JSON object only, no other text. It must match this JSON schema:\n' + JSON.stringify(schema), (c) => { t += c; }); return parseJson(t);
  }
}
