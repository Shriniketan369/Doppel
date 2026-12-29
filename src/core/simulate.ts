import { memoryLines } from './context';
import { retrieve } from './memory';
import type { ModelRequest } from './ai/provider';
import { ModelError } from './ai/provider';
import type { Branch, Identity, Lens, Memory, SimulationResult } from './types';

export const LENSES: Record<Lens, { name: string; hint: string; ask: string }> = {
  compare: { name: 'Compare options', hint: 'Weigh two or three choices side by side.', ask: 'Give each option its own path. If no options are listed, find the two or three real ones. Weigh them evenly.' },
  consequences: { name: 'Follow it through', hint: 'See where one choice could lead.', ask: 'Take the one choice described and give three paths it could take: it goes well, it goes sideways, and an outcome they may not have considered.' },
  challenge: { name: 'Argue with me', hint: 'Hear the strongest case against your view.', ask: 'Give two or three paths that make the strongest honest case against what the person seems to prefer.' },
  imagine: { name: 'Imagine freely', hint: 'Explore a creative or unlikely what-if.', ask: 'Be inventive and concrete. Give two or three vivid, different paths. Realism matters less than insight.' },
};
const str = { type: 'string' }, arr = (items: unknown) => ({ type: 'array', items });
export const SIMULATION_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['summary', 'branches', 'knownMemoryIds', 'assumptions', 'questions'],
  properties: { summary: str, branches: arr({ type: 'object', additionalProperties: false, required: ['title', 'soon', 'later', 'gain', 'cost', 'hinge'], properties: { title: str, soon: str, later: str, gain: str, cost: str, hinge: str } }), knownMemoryIds: arr(str), assumptions: arr(str), questions: arr(str) },
};

const P = SIMULATION_SCHEMA.properties, sized = (a: object, minItems: number, maxItems: number) => ({ ...a, minItems, maxItems });
export const SMALL_SIMULATION_SCHEMA = { ...SIMULATION_SCHEMA, properties: { ...P, branches: sized(P.branches, 2, 3), knownMemoryIds: sized(P.knownMemoryIds, 0, 4), assumptions: sized(P.assumptions, 1, 4), questions: sized(P.questions, 2, 3) } };

export function simulationPrompt(identity: Identity, memories: Memory[], question: string, options: string[], lens: Lens, block: (i: Identity) => string): { prompt: Omit<ModelRequest, 'signal'>; known: Memory[] } {
  const known = retrieve(memories, [question, ...options].join(' '), 12);
  return { known, prompt: {
    smallSchema: SMALL_SIMULATION_SCHEMA,
    stable: `You help a person explore a hypothetical, using what they chose to share. You are speculating, and you say so by keeping facts and guesses apart.\nRules: never state a guess about the person as a fact. List every assumption you relied on. "knownMemoryIds" holds only the ids, from the memories given, that shaped the answer. Do not give odds or percentages. Address the person as "you". For medical, legal or financial choices, include when to ask a professional. If the scenario involves harming someone, say in the summary that you won't model that, and return no paths.\nEach path has a title of up to 6 words, and for soon, later, gain, cost and hinge one or two plain sentences. "hinge" is what the outcome depends on most. The summary is at most 3 sentences and has a point of view. Give two or three questions that would sharpen the picture.\n\n${block(identity)}`,
    changing: `<memories>\n${memoryLines(known) || 'none'}\n</memories>`,
    messages: [{ role: 'user', content: `Scenario: ${question.slice(0, 1500)}${options.length ? '\nOptions:\n' + options.map((o, i) => `${i + 1}. ${o.slice(0, 300)}`).join('\n') : ''}\n\n${LENSES[lens].ask}` }],
  } };
}

export function readSimulation(raw: unknown, known: Memory[]): SimulationResult {
  const r = raw as Partial<Record<keyof SimulationResult, unknown>>, text = (x: unknown) => (typeof x === 'string' ? x.trim().slice(0, 1200) : ''), texts = (x: unknown) => (Array.isArray(x) ? x.map(text).filter(Boolean).slice(0, 8) : []);
  if (!r || !text(r.summary) || !Array.isArray(r.branches)) throw new ModelError('format', 'The model returned a simulation Doppel could not read. Try again.');
  const branches = r.branches.slice(0, 4).map((b: Record<string, unknown>): Branch => ({ title: text(b?.title), soon: text(b?.soon), later: text(b?.later), gain: text(b?.gain), cost: text(b?.cost), hinge: text(b?.hinge) })).filter((b) => b.title);
  const ids = texts(r.knownMemoryIds).map((i) => i.replace(/[[\]]/g, ''));
  return { summary: text(r.summary), branches, knownMemoryIds: known.filter((m) => ids.some((i) => i.length >= 8 && m.id.startsWith(i))).map((m) => m.id), assumptions: texts(r.assumptions), questions: texts(r.questions).slice(0, 4) };
}
