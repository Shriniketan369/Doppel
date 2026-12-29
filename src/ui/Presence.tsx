import { useEffect, useRef, useState } from 'react';
import { aiReady } from '../core/ai/provider';
import { device, useDevice } from '../core/ai/device';
import { store, useApp } from '../core/store';
import type { Memory, Message } from '../core/types';
import { Dialog, go, Icon, useMedia, when } from './bits';
import { useFrame } from './App';
import { useVoice, voice } from './voice';
import { MemoryForm } from './Library';

export function Presence() {
  const s = useApp(), v = useVoice(), narrow = useMedia('(max-width: 820px)'), c = s.conversations.find((x) => x.id === s.currentId) ?? null, ready = aiReady(s.settings.ai);
  const [text, setText] = useState(''), [ask, setAsk] = useState(false), [remember, setRemember] = useState<Message | null>(null), box = useRef<HTMLTextAreaElement>(null), log = useRef<HTMLDivElement>(null), stick = useRef(true);
  const d = useDevice(), local = s.settings.ai.provider === 'device', waking = d.phase === 'loading', percent = Math.round(d.progress * 100) + '%';
  useEffect(() => { if (local) device.load(s.settings.ai.model, false).catch(() => {}); }, [local, s.settings.ai.model]); // a failure is explained when a message is sent
  useFrame(narrow ? 0 : 0.36, narrow ? 0.52 : 0);
  const name = s.identity.name || 'Doppel', reply = s.reply?.conversationId === c?.id ? s.reply : null, failure = s.failure && s.failure.conversationId === c?.id ? s.failure : null, busy = !!s.reply;
  useEffect(() => () => voice.silence(), []);
  useEffect(() => { stick.current = true; }, [c?.id]);
  useEffect(() => { const e = log.current; if (e && stick.current) e.scrollTop = e.scrollHeight; }, [c?.messages.length, reply?.text, v.heard, failure, c?.id]);
  useEffect(() => { const b = box.current; if (b) { b.style.height = 'auto'; b.style.height = Math.min(b.scrollHeight, 160) + 'px'; } }, [text]);
  const send = () => { if (!text.trim() || busy) return; const t = text; setText(''); stick.current = true; void voice.type(t); };
  const talk = () => { if (v.session) voice.end(); else if (!s.profile.consents.speech) setAsk(true); else voice.begin(); };
  const fresh = () => { voice.silence(); if (c) void store.reviewConversation(c.id); store.open(null); box.current?.focus(); };
  const status = { off: '', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking' }[v.phase];
  return <main className="presence">
    <div className="nameplate"><strong>{name}</strong><span>{local && waking ? `Waking up, ${percent}` : status || 'AI counterpart'}</span></div>
    <section className="talk" aria-label="Conversation">
      <div className="talkbar"><span className="title">{c?.title ?? 'New conversation'}{c?.private && <em>Not saved</em>}</span>{c && c.messages.length > 1 && ready && <button className="quiet" disabled={s.reviewing} onClick={() => void store.reviewConversation(c.id, true)}>{s.reviewing ? 'Reviewing' : 'Suggest memories'}</button>}{c && <button className="iconbtn" aria-label="New conversation" title="New conversation" onClick={fresh}><Icon name="plus" /></button>}</div>
      <div className="log" ref={log} tabIndex={0} role="log" aria-label="Messages" onScroll={(e) => { const x = e.currentTarget; stick.current = x.scrollHeight - x.scrollTop - x.clientHeight < 60; }}>
        {!ready && waking ? <div className="empty"><h2>Getting ready</h2><p>The free model is downloading, {percent} so far. Keep this tab open. You can look around meanwhile.</p><progress value={d.progress} aria-label="Download" /></div>
          : !ready ? <div className="empty"><h2>{name} has no mind yet</h2><p>Give it one to start talking. There is a free one that runs on your computer. Everything else already works.</p><button className="primary" onClick={() => go('library/model')}>Choose a model</button></div>
          : !c?.messages.length && !reply && (c?.simulation ? <div className="empty"><h2>Talk it through</h2><p>{c.simulation.question}</p><p className="spec">Everything here is speculation.</p></div> : <div className="empty"><h2>{s.identity.callMe ? `Hello, ${s.identity.callMe}.` : 'Hello.'}</h2><p>Say what is on your mind, or start here:</p>{['What do you know about me so far?', 'Help me think through a decision.', 'Ask me something that helps you know me.'].map((q) => <button key={q} className="starter" onClick={() => void voice.type(q)}>{q}</button>)}</div>)}
        {c?.messages.map((m) => <Bubble key={m.id} m={m} name={name} memories={s.memories} onRemember={() => setRemember(m)} />)}
        {reply && <div className="msg assistant" aria-live="off"><b>{name}</b><p>{reply.text || <span className="dots" aria-label="Thinking"><i /><i /><i /></span>}</p></div>}
        {failure && <div className="fail" role="alert"><p>{failure.message}</p>{failure.kind === 'key' || failure.kind === 'model' ? <button className="secondary" onClick={() => go('library/model')}>Open Model</button> : c?.messages.at(-1)?.role === 'user' && <button className="secondary" onClick={() => void voice.retry()}>Try again</button>}</div>}
      </div>
      {v.error && <p className="bad pad" role="alert">{v.error} <button className="quiet" onClick={() => voice.clearError()}>Dismiss</button></p>}
      {v.session ? <div className={'live ' + v.phase}><div aria-live="polite"><strong>{v.phase === 'listening' ? <><i className="rec" />Microphone on</> : status}</strong><p>{v.phase === 'listening' ? v.heard || 'Go ahead, I am listening.' : v.phase === 'thinking' ? v.heard : 'Interrupt whenever you like.'}</p></div>
        {v.phase !== 'listening' && <button className="secondary" onClick={() => voice.interrupt()}>Interrupt</button>}<button className="secondary" onClick={() => voice.end()}>End voice</button></div>
        : <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}><textarea ref={box} rows={1} value={text} disabled={!ready} maxLength={8000} aria-label={`Message ${name}`} placeholder={`Message ${name}`} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
          <button type="button" className="iconbtn" aria-label="Start voice conversation" title="Start voice conversation" disabled={!ready || busy} onClick={talk}><Icon name="mic" /></button>
          {busy || v.phase === 'speaking' ? <button type="button" className="iconbtn go" aria-label="Stop" onClick={() => voice.interrupt()}><Icon name="stop" /></button> : <button className="iconbtn go" aria-label="Send" disabled={!text.trim() || !ready}><Icon name="send" /></button>}</form>}
    </section>
    {ask && <Dialog title="Before you use the microphone" onClose={() => setAsk(false)}><p>Your browser turns your speech into text. Chrome and Edge send the audio to Google or Microsoft to do this, and Safari may send it to Apple. Doppel receives only the text and never stores audio.</p><p>The panel shows "Microphone on" whenever it is listening.</p><div className="actions"><button className="primary" autoFocus onClick={() => { store.consent('speech'); setAsk(false); voice.begin(); }}>Agree and start</button><button className="quiet" onClick={() => setAsk(false)}>Not now</button></div></Dialog>}
    {remember && <Dialog title="Remember this" onClose={() => setRemember(null)}><MemoryForm start={remember.text.slice(0, 400)} onCancel={() => setRemember(null)} onSave={(m) => { store.addMemory({ ...m, ...(c && !c.private && { source: { type: 'conversation', conversationId: c.id, messageId: remember.id, quote: remember.text.slice(0, 300) } }) }); setRemember(null); store.notify('Remembered.'); }} /></Dialog>}
  </main>;
}

function Bubble({ m, name, memories, onRemember }: { m: Message; name: string; memories: Memory[]; onRemember: () => void }) {
  const [open, setOpen] = useState(false), used = (m.memoryIds ?? []).map((id) => memories.find((x) => x.id === id)).filter((x) => !!x);
  return <div className={'msg ' + m.role}><b>{m.role === 'user' ? 'You' : name}<time>{when(m.at)}</time></b><p>{m.text}{m.stopped && <em> (stopped)</em>}</p>
    <div className="under">{m.role === 'user' && <button className="quiet" onClick={onRemember}>Remember this</button>}{used.length > 0 && <button className="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{used.length === 1 ? '1 memory was available' : `${used.length} memories were available`}</button>}</div>
    {open && <ul className="used">{used.map((x) => <li key={x.id}>{x.text}</li>)}</ul>}</div>;
}
