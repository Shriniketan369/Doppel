import { describe, expect, it } from 'vitest';
import { buildFor, fit, withoutThinking } from '../../src/core/ai/device-models';
import { identityBlock } from '../../src/core/context';
import { SIMULATION_SCHEMA, simulationPrompt } from '../../src/core/simulate';
import { emptyIdentity } from '../../src/core/store';

const run = (parts: string[]) => { let t = ''; const w = withoutThinking((s) => { t += s; }); parts.forEach(w.push); w.end(); return t; };
describe('the free model', () => {
  it('keeps the newest messages and never exceeds the window', () => {
    const messages = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, content: `${i} ` + 'x'.repeat(300) }));
    const out = fit({ stable: 'rules\n<profile>\n' + 'p'.repeat(9000) + '\n</profile>', changing: 'm'.repeat(5000), messages }, 6000);
    expect(out[0].role).toBe('system'); expect(out[0].content).toContain('</profile>'); expect(out[1].role).toBe('user');
    expect(out.at(-1)!.content.startsWith('39 ')).toBe(true); expect(out.reduce((a, m) => a + m.content.length, 0)).toBeLessThanOrEqual(6002);
  });
  it('shortens one very long message instead of dropping it', () => {
    const out = fit({ stable: 's', changing: '', messages: [{ role: 'user', content: 'a'.repeat(9000) + 'END' }] }, 1000); expect(out).toHaveLength(2); expect(out[1].content.endsWith('END')).toBe(true); expect(out[1].content.length).toBeLessThan(1000);
  });
  it('hides reasoning and passes ordinary text through', () => {
    expect(run(['<th', 'ink>\nplan', ' more</thi', 'nk>\n\nHel', 'lo'])).toBe('Hello'); expect(run(['Hel', 'lo <b>'])).toBe('Hello <b>'); expect(run(['<'])).toBe('<');
  });
  it('chooses a build the graphics chip can run', () => { expect(buildFor('Qwen3.5-4B', true)).toBe('Qwen3.5-4B-q4f16_1'); expect(buildFor('Qwen3.5-4B', false)).toBe('Qwen3.5-2B-q4f32_1'); });
});

describe('simulations on a small model', () => {
  it('ask for filled lists but keep the same fields', () => {
    const { prompt } = simulationPrompt(emptyIdentity(), [], 'Should I move?', [], 'compare', identityBlock), s = prompt.smallSchema as typeof SIMULATION_SCHEMA;
    expect(Object.keys(s.properties)).toEqual(Object.keys(SIMULATION_SCHEMA.properties)); expect(s.properties.branches).toMatchObject({ minItems: 2, maxItems: 3 }); expect(SIMULATION_SCHEMA.properties.branches).not.toHaveProperty('minItems');
  });
});
