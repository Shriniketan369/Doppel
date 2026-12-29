const Impl = () => window.SpeechRecognition ?? window.webkitSpeechRecognition;
export const canListen = () => !!Impl();

const MESSAGES: Record<string, string> = {
  'not-allowed': 'The microphone is blocked for this page. Allow it in the address bar, then try again.', 'service-not-allowed': 'This browser does not allow speech recognition here. Chrome, Edge and Safari support it.',
  'audio-capture': 'No microphone was found. Connect one, then try again.', network: 'Speech recognition lost its connection. Check your network, then try again.', 'language-not-supported': 'Speech recognition does not support the chosen language in this browser.',
};

/** Continuous listening with a short pause to decide that the person has finished speaking. */
export class Listener {
  private rec: SpeechRecognition | null = null; private want = false; private said = ''; private timer = 0; private quick = 0;
  constructor(private lang: () => string, private on: { interim(t: string): void; done(t: string): void; error(m: string): void }) {}
  get active() { return this.want; }

  start() {
    if (this.want) return; const C = Impl(); if (!C) { this.on.error(MESSAGES['service-not-allowed']); return; }
    this.want = true; this.said = ''; this.quick = 0; this.run(C);
  }
  private run(C: typeof SpeechRecognition) {
    const r = (this.rec = new C()); r.lang = this.lang(); r.continuous = true; r.interimResults = true; const began = Date.now(); let base = this.said;
    r.onresult = (e) => {
      if (this.rec !== r || !this.want) return; let fin = '', mid = '';
      for (let i = 0; i < e.results.length; i++) { const x = e.results[i]; if (x.isFinal) fin += x[0].transcript + ' '; else mid += x[0].transcript; }
      this.said = (base + ' ' + fin).trim(); const all = (this.said + ' ' + mid).trim(); if (!all) return;
      this.on.interim(all); clearTimeout(this.timer); this.timer = window.setTimeout(() => this.finish(all), mid ? 1600 : 850);
    };
    r.onerror = (e) => { if (this.rec !== r || e.error === 'no-speech' || e.error === 'aborted') return; this.stop(); this.on.error(MESSAGES[e.error] ?? 'Speech recognition stopped. Try again.'); };
    r.onend = () => {
      if (this.rec !== r || !this.want) return; base = this.said; // browsers end sessions on their own, so continue
      this.quick = Date.now() - began < 800 ? this.quick + 1 : 0;
      if (this.quick > 4) { this.stop(); this.on.error('Speech recognition keeps stopping in this browser. You can type instead.'); return; } setTimeout(() => { if (this.want && this.rec === r) this.run(C); }, 250);
    };
    try { r.start(); } catch { this.stop(); this.on.error('The microphone could not start. Try again.'); }
  }
  private finish(t: string) { if (!this.want) return; this.stop(); this.on.done(t); }
  stop() { this.want = false; clearTimeout(this.timer); const r = this.rec; this.rec = null; try { r?.abort(); } catch { /* already stopped */ } }
}
