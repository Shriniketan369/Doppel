/** One mouth shape: `t` seconds from now, lasting `d`, with weight `w`. Names follow the Oculus viseme set. */
export interface VisemeEvent { v: string; t: number; d: number; w: number }

const RULES: [RegExp, string[]][] = [
  [/^(tion|sion)/, ['CH', 'E', 'nn']], [/^(ough|augh)/, ['O', 'FF']], [/^(igh|eye)/, ['aa', 'I']],
  [/^(th)/, ['TH']], [/^(ch|tch|sh|j|dg)/, ['CH']], [/^(ph|f|v)/, ['FF']], [/^(wh|w)/, ['U']], [/^(qu)/, ['kk', 'U']], [/^(ck|k|g|q|x|c(?![eiy]))/, ['kk']],
  [/^(ng|nn|n)/, ['nn']], [/^(ll|l)/, ['nn']], [/^(rr|r|wr)/, ['RR']], [/^(b|p|m)\1?/, ['PP']], [/^(tt|t|dd|d)/, ['DD']], [/^(ss|s|z|c)/, ['SS']],
  [/^(oo|ou|ew|ue|u)/, ['U']], [/^(ow|oa|aw|au|o)/, ['O']], [/^(oi|oy)/, ['O', 'I']], [/^(ee|ea|ie|ei|ey)/, ['I']], [/^(ai|ay)/, ['E', 'I']],
  [/^(e)$/, []], [/^(e)/, ['E']], [/^(i|y)/, ['I']], [/^(a)/, ['aa']], [/^(h)/, []],
];
const VOWEL = new Set(['aa', 'E', 'I', 'O', 'U']);
const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** Approximate mouth shapes from English spelling. The browser's built-in voices expose no phonemes. */
export function wordToVisemes(word: string): string[] {
  let s = word.toLowerCase().replace(/\d/g, (d) => DIGITS[+d]).replace(/[^a-z]/g, ''); const out: string[] = [];
  while (s) { const r = RULES.find(([re]) => re.test(s)); if (!r) { s = s.slice(1); continue; } out.push(...r[1]); s = s.slice(r[0].exec(s)![0].length); }
  return out;
}

/** Roughly how long a word takes to say, in seconds, at the given rate. */
export const wordSeconds = (word: string, rate = 1) => {
  const v = wordToVisemes(word); return Math.max(0.12, v.reduce((a, x) => a + (VOWEL.has(x) ? 0.105 : 0.062), 0.03)) / rate;
};

export function visemeTrack(word: string, start: number, duration: number): VisemeEvent[] {
  const v = wordToVisemes(word), total = v.reduce((a, x) => a + (VOWEL.has(x) ? 1.7 : 1), 0) || 1; let t = start;
  return v.map((x) => { const d = ((VOWEL.has(x) ? 1.7 : 1) / total) * duration; const e = { v: x, t, d, w: VOWEL.has(x) ? 0.85 : x === 'PP' || x === 'FF' ? 1 : 0.7 }; t += d; return e; });
}

/** A whole phrase, used when the voice does not report word timing. */
export function phraseTrack(text: string, rate = 1): VisemeEvent[] {
  let t = 0; const out: VisemeEvent[] = [];
  for (const w of text.split(/\s+/).filter(Boolean)) { const d = wordSeconds(w, rate); out.push(...visemeTrack(w, t, d)); t += d + 0.03 / rate + (/[.!?]$/.test(w) ? 0.38 : /[,;:]$/.test(w) ? 0.2 : 0) / rate; }
  return out;
}
