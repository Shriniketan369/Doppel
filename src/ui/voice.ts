import { useSyncExternalStore } from 'react';
import { store } from '../core/store';
import { canListen, Listener } from '../voice/listener';
import { canSpeak, Sentences, Speaker } from '../voice/speaker';
import { stage } from './stage';

export interface VoiceState { phase: 'off' | 'listening' | 'thinking' | 'speaking'; session: boolean; heard: string; error: string | null }

/** Joins listening, the model and speaking into one turn-taking loop. */
class VoiceLoop {
  state: VoiceState = { phase: 'off', session: false, heard: '', error: null };
  private subs = new Set<() => void>();
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  private set(p: Partial<VoiceState>) {
    this.state = { ...this.state, ...p }; const f = this.state.phase; stage.figure?.setPresence(f === 'off' ? 'idle' : f); this.subs.forEach((x) => x());
  }
  private speaker = new Speaker({ mouth: (e) => stage.figure?.mouth(e), hush: () => stage.figure?.hush() }, () => store.state.settings.voice, {
    start: () => { this.set({ phase: 'speaking' }); if (this.state.session && store.state.settings.voice.interrupt) this.listener.start(); },
    idle: () => { if (this.state.session) this.listen(); else this.set({ phase: 'off' }); },
    error: (error) => this.set({ error }),
  });
  private listener = new Listener(() => store.state.settings.voice.lang, {
    interim: (heard) => { if (this.state.phase === 'speaking') { if (heard.split(' ').length < 2) return; this.halt(); this.set({ phase: 'listening' }); } this.set({ heard }); },
    done: (t) => { void this.turn(t); },
    error: (error) => { this.halt(); this.set({ phase: 'off', session: false, heard: '', error }); },
  });
  private turnId = 0;
  private halt() { this.turnId++; store.stop(); const s = this.state.session; this.state.session = false; this.speaker.cancel(); this.state.session = s; }

  begin() { if (!canListen()) { this.set({ error: 'This browser has no speech recognition. Chrome, Edge and Safari support it. You can still type, and hear replies aloud.' }); return; } this.halt(); this.set({ session: true, error: null }); this.listen(); }
  private listen() { this.set({ phase: 'listening', heard: '' }); this.listener.start(); }
  /** Stops the reply and gives the turn back to the person. */
  interrupt() { this.halt(); if (this.state.session) this.listen(); else this.set({ phase: 'off' }); }
  end() { this.listener.stop(); this.halt(); this.set({ phase: 'off', session: false, heard: '' }); const c = store.state.currentId; if (c) void store.reviewConversation(c); }
  clearError() { this.set({ error: null }); }

  private async turn(text: string) { this.listener.stop(); this.set({ heard: text }); await this.reply((onText) => store.say(text, { spoken: true, onText }), true); }
  /** Sends typed text. The reply is spoken when "read replies aloud" is on or a voice session is running. */
  async type(text: string) { if (this.state.session) { this.listener.stop(); this.halt(); } await this.reply((onText) => store.say(text, { onText }), this.state.session || store.state.settings.voice.readAloud); }
  async retry() { await this.reply((onText) => store.retry(onText), this.state.session || store.state.settings.voice.readAloud); }

  private async reply(run: (onText?: (s: string) => void) => Promise<void>, aloud: boolean) {
    this.set({ phase: 'thinking', error: null }); const id = ++this.turnId, speak = aloud && canSpeak(), s = new Sentences((x) => this.speaker.add(x));
    if (speak) this.speaker.open(); else if (aloud) this.set({ error: 'This browser cannot speak. The reply is shown as text.' });
    await run(speak ? (t) => { if (id === this.turnId) s.push(t); } : undefined);
    if (id !== this.turnId) return; // interrupted meanwhile
    if (store.state.failure) { if (this.state.session) { this.listener.stop(); this.set({ session: false }); } this.speaker.cancel(); this.set({ phase: 'off', heard: '' }); return; }
    if (speak) { s.end(); this.speaker.close(); } else if (this.state.session) this.listen(); else { this.set({ phase: 'off' }); stage.figure?.smile(0.18, 1.6); }
  }
  /** Plays a line in the chosen voice, for the settings page. */
  sample(text: string) { this.halt(); this.set({ error: null }); this.speaker.open(); this.speaker.add(text); this.speaker.close(); }
  silence() { this.listener.stop(); this.halt(); this.set({ phase: 'off', session: false, heard: '' }); }
}
export const voice = new VoiceLoop();
export const useVoice = () => useSyncExternalStore(voice.subscribe, () => voice.state);
