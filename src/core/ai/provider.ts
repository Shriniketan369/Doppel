import type { AiSettings } from '../types';

export interface ModelRequest { stable: string; changing: string; messages: { role: 'user' | 'assistant'; content: string }[]; signal?: AbortSignal; maxTokens?: number;
  /** A tighter form of the schema for small models, which otherwise leave lists empty. */ smallSchema?: Record<string, unknown> }

/** The only interface the rest of the app uses to reach a language model. */
export interface ModelProvider {
  stream(req: ModelRequest, onText: (chunk: string) => void): Promise<void>;
  json(req: ModelRequest, schema: Record<string, unknown>): Promise<unknown>;
}

export type FailureKind = 'key' | 'model' | 'limit' | 'credit' | 'network' | 'refused' | 'busy' | 'format' | 'other';
export class ModelError extends Error { constructor(readonly kind: FailureKind, message: string) { super(message); } }

export function fromStatus(status: number, detail = ''): ModelError {
  if (/credit balance|insufficient_quota|billing/i.test(detail)) return new ModelError('credit', 'The model account has no credit left. Add credit with your provider, then try again.');
  if (status === 401 || status === 403) return new ModelError('key', 'The model provider did not accept your API key. Check it under Library, Model.');
  if (status === 404) return new ModelError('model', 'The provider does not offer that model to this key. Choose another under Library, Model.');
  if (status === 429) return new ModelError('limit', 'The model provider is limiting requests. Wait a moment and try again.');
  if (status >= 500) return new ModelError('busy', 'The model provider is having trouble. Your message is saved, so you can try again.');
  return new ModelError('other', `The model provider returned an error (${status}). ${detail.slice(0, 160)}`.trim());
}
export const offline = () => new ModelError('network', navigator.onLine === false ? 'You are offline. Your message is saved, so you can try again when you reconnect.' : 'Could not reach the model provider. Check your connection, then try again.');

export function parseJson(text: string): unknown {
  const s = text.indexOf('{'), e = text.lastIndexOf('}');
  try { return JSON.parse(text.slice(s, e + 1)); } catch { throw new ModelError('format', 'The model returned an answer Doppel could not read. Try again.'); }
}

export async function createProvider(s: AiSettings): Promise<ModelProvider> {
  if (s.provider === 'device') return new (await import('./device')).DeviceProvider(s);
  if (s.provider === 'anthropic') return new (await import('./anthropic')).AnthropicProvider(s);
  if (s.provider === 'compatible') return new (await import('./compatible')).CompatibleProvider(s);
  throw new ModelError('key', 'Connect a language model first.');
}
export const aiReady = (s: AiSettings) => (s.provider === 'device' ? !!s.model : s.provider === 'anthropic' ? !!s.key : s.provider === 'compatible' ? !!s.baseUrl && !!s.model : false);
export const CLAUDE_MODELS = [
  { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', note: 'Recommended. $2 in, $10 out per million tokens.' },
  { id: 'claude-opus-5-6', name: 'Claude Opus 5.6', note: 'Deeper reasoning. $4 in, $20 out.' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', note: 'Fastest and cheapest. $0.10 in, $0.50 out.' },
];
