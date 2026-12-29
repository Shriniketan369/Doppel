import { phraseTrack, visemeTrack, wordSeconds, type VisemeEvent } from './visemes';
import type { VoiceSettings } from '../core/types';

interface Mouth { mouth(e: VisemeEvent[]): void; hush(): void }
export const canSpeak = () => 'speechSynthesis' in window;

export function voices(): Promise<SpeechSynthesisVoice[]> {
  if (!canSpeak()) return Promise.resolve([]);
  const now = speechSynthesis.getVoices(); if (now.length) return Promise.resolve(now);
  return new Promise((r) => { const done = () => r(speechSynthesis.getVoices()); speechSynthesis.addEventListener('voiceschanged', done, { once: true }); setTimeout(done, 1500); });
}

/** Splits streamed text at sentence ends, so speech starts before the reply is complete. */
export class Sentences {
  private buf = '';
  constructor(private emit: (s: string) => void) {}
  push(t: string) {
    this.buf += t; let m: RegExpExecArray | null;
    while ((m = /^([\s\S]{12,}?[.!?…]["')\]]?)\s+/.exec(this.buf)) || (this.buf.length > 220 && (m = /^([\s\S]{80,200}[,;:])\s+/.exec(this.buf)))) {
      if (/\b(?:Mr|Mrs|Ms|Dr|St|vs|e\.g|i\.e)\.$/.test(m[1]) && this.buf.length < 200) { const more = /^([\s\S]{12,}?\.\s[\s\S]*?[.!?…])\s+/.exec(this.buf); if (!more) return; m = more; }
      this.emit(m[1].trim()); this.buf = this.buf.slice(m[0].length);
    }
  }
  end() { if (this.buf.trim()) this.emit(this.buf.trim()); this.buf = ''; }
}

/** Speaks a queue of sentences with the browser's voices and moves the counterpart's mouth in time. */
export class Speaker {
  private queue: string[] = []; private active: SpeechSynthesisUtterance | null = null; private closed = true; private watchdog = 0;
  constructor(private mouth: Mouth, private settings: () => VoiceSettings, private on: { start(): void; idle(): void; error(m: string): void }) {}
  get speaking() { return !!this.active || this.queue.length > 0; }
  open() { this.closed = false; }
  add(s: string) { const clean = s.replace(/[*_#`>]/g, '').trim(); if (!clean) return; this.queue.push(clean); this.next(); }
  /** No more sentences are coming. */
  close() { this.closed = true; if (!this.speaking) this.on.idle(); }

  private next() {
    if (this.active) return; const text = this.queue.shift();
    if (!text) { if (this.closed) this.on.idle(); return; }
    const s = this.settings(), u = (this.active = new SpeechSynthesisUtterance(text)); const v = speechSynthesis.getVoices().find((x) => x.voiceURI === s.uri);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = s.lang; u.rate = s.rate; u.pitch = s.pitch;
    let timed = false, ended = false;
    const finish = () => { if (ended) return; ended = true; clearTimeout(this.watchdog); if (this.active !== u) return; this.active = null; this.mouth.hush(); this.next(); };
    u.onstart = () => {
      if (this.active !== u) return; this.on.start(); this.mouth.mouth(phraseTrack(text, s.rate));
      // Some browsers never report the end of an utterance.
      this.watchdog = window.setTimeout(() => { if (!speechSynthesis.speaking) finish(); }, (text.length * 90) / s.rate + 6000);
    };
    u.onboundary = (e) => {
      if (this.active !== u || (e.name && e.name !== 'word')) return; const w = /^\S+/.exec(text.slice(e.charIndex))?.[0]; if (!w) return;
      if (!timed) { timed = true; this.mouth.hush(); } this.mouth.mouth(visemeTrack(w, 0, wordSeconds(w, s.rate)));
    };
    u.onend = finish;
    u.onerror = (e) => { if (e.error !== 'canceled' && e.error !== 'interrupted') { this.queue = []; this.on.error(e.error === 'not-allowed' ? 'The browser blocked speech until you interact with the page. Press the voice button again.' : 'This voice could not be played. Try another under Library, Voice.'); } finish(); };
    speechSynthesis.speak(u);
  }
  cancel() { this.queue = []; this.closed = true; const was = this.active; this.active = null; clearTimeout(this.watchdog); if (canSpeak()) speechSynthesis.cancel(); this.mouth.hush(); if (was) this.on.idle(); }
}
