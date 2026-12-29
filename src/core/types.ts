import type { Look } from '../avatar/look';
import type { Mode } from '../avatar/Counterpart';

export const TRAITS = {
  warmth: ['Reserved', 'Warm'], directness: ['Diplomatic', 'Blunt'], humour: ['Serious', 'Playful'],
  formality: ['Casual', 'Formal'], detail: ['Brief', 'Thorough'], challenge: ['Supportive', 'Challenging'],
} as const;
export type TraitId = keyof typeof TRAITS;

export interface Experience { id: string; title: string; text: string }
export interface Identity {
  /** What the counterpart is called. */
  name: string;
  /** What it calls the person. */
  callMe: string;
  about: string;
  traits: Record<TraitId, number>;
  interests: string[];
  knowledge: string[];
  values: string[];
  experiences: Experience[];
  instructions: string;
  avoid: string;
}

export const CATEGORIES = ['About me', 'People', 'Work', 'Preferences', 'Goals', 'Experiences', 'Other'] as const;
export type Category = (typeof CATEGORIES)[number];
export interface Memory {
  id: string; text: string; category: Category;
  /** stated: the person said it. inferred: a conclusion drawn from what they said. */
  kind: 'stated' | 'inferred';
  confidence: number;
  status: 'approved' | 'suggested';
  pinned: boolean;
  source: { type: 'written' } | { type: 'conversation'; conversationId: string; messageId: string; quote: string };
  createdAt: number; updatedAt: number;
}

export interface Message { id: string; role: 'user' | 'assistant'; text: string; at: number; memoryIds?: string[]; spoken?: boolean; stopped?: boolean }
export interface Conversation { id: string; title: string; createdAt: number; updatedAt: number; messages: Message[]; reviewedUpTo: number; simulation?: Simulation; private?: boolean }

export type Lens = 'compare' | 'consequences' | 'challenge' | 'imagine';
export interface Branch { title: string; soon: string; later: string; gain: string; cost: string; hinge: string }
export interface SimulationResult { summary: string; branches: Branch[]; knownMemoryIds: string[]; assumptions: string[]; questions: string[] }
export interface Simulation { id: string; question: string; options: string[]; lens: Lens; result: SimulationResult; createdAt: number }

export interface AiSettings { provider: 'device' | 'anthropic' | 'compatible' | null; model: string; key: string; baseUrl: string }
export interface VoiceSettings { uri: string; rate: number; pitch: number; readAloud: boolean; interrupt: boolean; lang: string }
export interface Settings { mode: Mode; look: Look; ai: AiSettings; voice: VoiceSettings; suggestMemories: boolean; keepHistory: boolean }
export interface Activity { id: string; at: number; what: string }
export interface Consents { adult: number; aiDisclosure: number; speech: number | null; model: number | null }
export interface Profile { createdAt: number; onboarded: boolean; consents: Consents }

export const uid = () => crypto.randomUUID();
