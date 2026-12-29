import Anthropic from '@anthropic-ai/sdk';
import type { AiSettings } from '../types';
import { fromStatus, ModelError, offline, parseJson, type ModelProvider, type ModelRequest } from './provider';

/** Calls Claude straight from the browser with the person's own key. No Doppel server sees the key or the text. */
export class AnthropicProvider implements ModelProvider {
  private client: Anthropic;
  constructor(private s: AiSettings) { this.client = new Anthropic({ apiKey: s.key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 90_000 }); }

  private body(req: ModelRequest) {
    // If a safety classifier declines, the service can route to another model. Haiku has no such route.
    const reroute = this.s.model.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };
    return {
      model: this.s.model, max_tokens: req.maxTokens ?? 4000,
      system: [{ type: 'text' as const, text: req.stable, cache_control: { type: 'ephemeral' as const } }, { type: 'text' as const, text: req.changing }],
      messages: req.messages, ...reroute,
    };
  }
  async stream(req: ModelRequest, onText: (c: string) => void) {
    try {
      const s = this.client.beta.messages.stream({ ...this.body(req), output_config: { effort: 'low' } }, { signal: req.signal });
      s.on('text', onText); this.check((await s.finalMessage()).stop_reason);
    } catch (e) { throw translate(e, req.signal); }
  }
  async json(req: ModelRequest, schema: Record<string, unknown>) {
    try {
      const s = this.client.beta.messages.stream({ ...this.body(req), output_config: { effort: 'medium', format: { type: 'json_schema', schema } } }, { signal: req.signal });
      const m = await s.finalMessage(); this.check(m.stop_reason);
      return parseJson(m.content.map((b) => (b.type === 'text' ? b.text : '')).join(''));
    } catch (e) { throw translate(e, req.signal); }
  }
  private check(stop: string | null) {
    if (stop === 'refusal') throw new ModelError('refused', 'The model declined to answer that. Try putting it another way.');
    if (stop === 'schema_enforcement_failed') throw new ModelError('format', 'The model returned an answer Doppel could not read. Try again.');
  }
}
function translate(e: unknown, signal?: AbortSignal): unknown {
  if (e instanceof ModelError) return e;
  if (signal?.aborted || e instanceof Anthropic.APIUserAbortError) return new DOMException('Stopped', 'AbortError');
  if (e instanceof Anthropic.APIConnectionError) return offline();
  if (e instanceof Anthropic.APIError) return fromStatus(e.status ?? 500, e.message);
  return new ModelError('other', 'Something went wrong while talking to the model. Try again.');
}
