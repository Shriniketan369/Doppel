import { useMemo, useState } from 'react';
import { aiReady } from '../core/ai/provider';
import { terms } from '../core/memory';
import { store, useApp } from '../core/store';
import { CATEGORIES, type Category, type Memory } from '../core/types';
import { Confirm, download, Field, go, Icon, Toggle, useMedia, when } from './bits';
import { useFrame } from './App';
import { IdentityEditor, LookEditor, ModelForm, VoiceForm } from './forms';

const PAGES = { conversations: 'Conversations', memory: 'Memory', identity: 'Identity', appearance: 'Appearance', voice: 'Voice', model: 'Model', privacy: 'Privacy and account', activity: 'Activity' } as const;
type Page = keyof typeof PAGES;

export function Library({ page }: { page: string }) {
  const s = useApp(), p = (page in PAGES ? page : 'conversations') as Page, waiting = s.memories.filter((m) => m.status === 'suggested').length;
  const nav = <nav className="side" aria-label="Library">{(Object.keys(PAGES) as Page[]).map((k) => <a key={k} href={'#/library/' + k} aria-current={k === p ? 'page' : undefined}>{PAGES[k]}{k === 'memory' && waiting > 0 && <span className="count" aria-label={`${waiting} to review`}>{waiting}</span>}</a>)}</nav>;
  if (p === 'appearance') return <Appearance nav={nav} />;
  return <main className="page lib">{nav}<div className="column" key={p}><h1>{PAGES[p]}</h1>{p === 'conversations' ? <Conversations /> : p === 'memory' ? <MemoryPage /> : p === 'identity' ? <IdentityEditor /> : p === 'voice' ? <VoiceForm /> : p === 'model' ? <><p className="lead">{aiReady(s.settings.ai) ? `Connected to ${s.settings.ai.model}.` : 'Not connected.'} You can switch provider at any time. Identity and memory stay the same.</p><ModelForm /></> : p === 'privacy' ? <Privacy /> : <ActivityPage />}</div></main>;
}

function Appearance({ nav }: { nav: React.ReactNode }) {
  const narrow = useMedia('(max-width: 820px)'); useFrame(narrow ? 0 : 0.4, narrow ? 0.58 : 0, true);
  return <main className="panel setup look">{nav}<div className="scroll"><h1 className="small">Appearance</h1><LookEditor /></div></main>;
}

function Conversations() {
  const { conversations } = useApp(), [q, setQ] = useState(''), [edit, setEdit] = useState<{ id: string; t: string } | null>(null), n = q.toLowerCase();
  const list = conversations.filter((c) => c.messages.length || c.simulation).filter((c) => !n || c.title.toLowerCase().includes(n) || c.messages.some((m) => m.text.toLowerCase().includes(n)));
  return <><div className="actions between"><input type="search" aria-label="Search conversations" placeholder="Search conversations" value={q} onChange={(e) => setQ(e.target.value)} /><button className="primary" onClick={() => { store.open(null); go(''); }}>New conversation</button></div>
    {!list.length && <p className="sub">{n ? 'No conversation matches that search.' : 'Your conversations will be kept here.'}</p>}
    {list.map((c) => <article className="row" key={c.id}>{edit?.id === c.id ? <form className="inline" onSubmit={(e) => { e.preventDefault(); store.renameConversation(c.id, edit.t); setEdit(null); }}><input autoFocus aria-label="Title" value={edit.t} onChange={(e) => setEdit({ ...edit, t: e.target.value })} /><button className="secondary">Save</button></form>
      : <button className="rowlink" onClick={() => { store.open(c.id); go(''); }}><strong>{c.title}</strong><span>{c.simulation ? 'Simulation, ' : ''}{c.messages.length} {c.messages.length === 1 ? 'message' : 'messages'}, {when(c.updatedAt)}{c.private && ', not saved'}</span></button>}
      <button className="quiet" onClick={() => setEdit({ id: c.id, t: c.title })}>Rename</button><Confirm ask="Delete this?" onYes={() => store.deleteConversation(c.id)}>Delete</Confirm></article>)}</>;
}

export function MemoryForm({ start = '', category = 'About me', onSave, onCancel }: { start?: string; category?: Category; onSave: (m: { text: string; category: Category }) => void; onCancel?: () => void }) {
  const [t, setT] = useState(start), [c, setC] = useState<Category>(category);
  return <form className="stack tight" onSubmit={(e) => { e.preventDefault(); if (t.trim()) { onSave({ text: t, category: c }); setT(''); } }}><Field label="Memory"><textarea rows={3} maxLength={400} value={t} onChange={(e) => setT(e.target.value)} autoFocus={!!onCancel} /></Field><Field label="Category"><select value={c} onChange={(e) => setC(e.target.value as Category)}>{CATEGORIES.map((x) => <option key={x}>{x}</option>)}</select></Field>
    <div className="actions"><button className="primary" disabled={!t.trim()}>Save memory</button>{onCancel && <button type="button" className="quiet" onClick={onCancel}>Cancel</button>}</div></form>;
}

function MemoryPage() {
  const s = useApp(), [adding, setAdding] = useState(false), [q, setQ] = useState(''), [cat, setCat] = useState<Category | 'All'>('All');
  const waiting = s.memories.filter((m) => m.status === 'suggested'), kept = s.memories.filter((m) => m.status === 'approved');
  const list = useMemo(() => { const w = terms(q); return kept.filter((m) => (cat === 'All' || m.category === cat) && (!w.length || w.every((x) => terms(m.text).some((y) => y.startsWith(x))))).sort((a, b) => +b.pinned - +a.pinned || b.updatedAt - a.updatedAt); }, [kept, q, cat]);
  return <><p className="lead">Your counterpart uses only the memories you approve. You can read, correct or delete each one.</p>
    {waiting.length > 0 && <section className="waiting"><h2>Waiting for you</h2>{waiting.map((m) => <MemoryRow key={m.id} m={m} />)}</section>}
    <section>{adding ? <MemoryForm onCancel={() => setAdding(false)} onSave={(m) => { store.addMemory(m); setAdding(false); }} /> : <div className="actions between"><input type="search" aria-label="Search memories" placeholder="Search memories" value={q} onChange={(e) => setQ(e.target.value)} /><button className="primary" onClick={() => setAdding(true)}>Add memory</button></div>}
      {kept.length > 0 && <div className="chips" role="group" aria-label="Category">{(['All', ...CATEGORIES] as const).filter((c) => c === 'All' || kept.some((m) => m.category === c)).map((c) => <button key={c} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>}
      {!kept.length && !adding && <p className="sub">No memories yet. Add one, or talk for a while and choose "Suggest memories".</p>}{kept.length > 0 && !list.length && <p className="sub">No memory matches.</p>}
      {list.map((m) => <MemoryRow key={m.id} m={m} />)}</section></>;
}

function MemoryRow({ m }: { m: Memory }) {
  const { conversations } = useApp(), [edit, setEdit] = useState(false), src = m.source, from = src.type === 'conversation' ? conversations.find((c) => c.id === src.conversationId) : null;
  if (edit) return <article className="row"><MemoryForm start={m.text} category={m.category} onCancel={() => setEdit(false)} onSave={(x) => { store.updateMemory(m.id, { ...x, text: x.text.trim(), kind: 'stated', confidence: 1, status: 'approved' }); setEdit(false); }} /></article>;
  return <article className={'row mem ' + m.kind}><div><p>{m.text}</p><p className="meta"><span className={'kind ' + m.kind}>{m.kind === 'stated' ? 'You said this' : `Inferred, ${m.confidence >= 0.6 ? 'fairly sure' : 'unsure'}`}</span><span>{m.category}</span><span>{when(m.updatedAt)}</span></p>{src.type === 'conversation' && <blockquote>{src.quote}{from && <button className="quiet" onClick={() => { store.open(from.id); go(''); }}>Open conversation</button>}</blockquote>}</div>
    <div className="tools">{m.status === 'suggested' ? <><button className="secondary" onClick={() => store.updateMemory(m.id, { status: 'approved' })}><Icon name="check" />Keep</button><button className="quiet" onClick={() => setEdit(true)}>Edit</button><button className="quiet" onClick={() => store.deleteMemory(m.id)}>Discard</button></>
      : <><button className="iconbtn" aria-pressed={m.pinned} aria-label={m.pinned ? 'Unpin' : 'Pin, so it is always used'} title={m.pinned ? 'Unpin' : 'Pin, so it is always used'} onClick={() => store.updateMemory(m.id, { pinned: !m.pinned })}><Icon name="pin" /></button>{m.kind === 'inferred' && <button className="quiet" onClick={() => store.updateMemory(m.id, { kind: 'stated', confidence: 1 })}>Confirm as fact</button>}<button className="quiet" onClick={() => setEdit(true)}>Edit</button><Confirm ask="Delete this?" onYes={() => store.deleteMemory(m.id)}>Delete</Confirm></>}</div></article>;
}

function Privacy() {
  const s = useApp(), set = store.setSettings.bind(store), [a, setA] = useState(''), [b, setB] = useState(''), [d, setD] = useState(''), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null), slug = () => new Date().toISOString().slice(0, 10);
  const attempt = async (f: () => Promise<void>, ok?: string) => { try { await f(); if (ok) setMsg({ ok: true, t: ok }); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); } };
  return <div className="stack wide">
    <section><h3>Where your data goes</h3><p>Your account lives in this browser, encrypted with your passphrase. Clearing the browser's site data deletes it, so keep a backup.</p><p>With the free model, your words stay on this computer. If you connect Claude or another service instead, your profile, relevant memories and recent messages go there when you talk or run a simulation. When you use the microphone, your browser may send audio to its maker for recognition. Voices marked "online" send reply text to the voice's maker.</p>
      <p className="sub">{s.profile.consents.model ? `You agreed to use a model provider on ${new Date(s.profile.consents.model).toLocaleDateString()}. ` : ''}{s.profile.consents.speech ? `You agreed to speech recognition on ${new Date(s.profile.consents.speech).toLocaleDateString()}.` : 'You have not agreed to speech recognition.'}</p>
      {s.profile.consents.speech && <button className="secondary" onClick={() => { store.setProfile({ consents: { ...s.profile.consents, speech: null } }); store.log('Withdrew agreement to speech recognition'); }}>Withdraw microphone agreement</button>}</section>
    <section><Toggle label="Keep conversation history" hint="When off, new conversations disappear when you lock Doppel or close the page." on={s.settings.keepHistory} onChange={(keepHistory) => set({ keepHistory })} /><Toggle label="Suggest memories after conversations" hint="Suggestions are never used until you approve them. Each review reads the new messages with your model." on={s.settings.suggestMemories} onChange={(suggestMemories) => set({ suggestMemories })} /></section>
    <section><h3>Copies</h3><div className="actions"><button className="secondary" onClick={() => void store.backup().then((x) => download(`doppel-backup-${slug()}.json`, x))}>Download encrypted backup</button><button className="secondary" onClick={() => download(`doppel-readable-${slug()}.json`, store.exportReadable())}>Download readable copy</button></div><p className="hint">The backup includes your API key in encrypted form. The readable copy leaves the key out, and anyone who opens the file can read it.</p></section>
    <section><h3>Change passphrase</h3><form className="stack tight" onSubmit={(e) => { e.preventDefault(); void attempt(async () => { await store.changePassphrase(a, b); setA(''); setB(''); }, 'Passphrase changed. Earlier backups still open with the old one.'); }}><input hidden autoComplete="username" value={s.account?.name ?? ''} readOnly /><Field label="Current passphrase"><input type="password" autoComplete="current-password" value={a} onChange={(e) => setA(e.target.value)} required /></Field><Field label="New passphrase"><input type="password" autoComplete="new-password" minLength={10} value={b} onChange={(e) => setB(e.target.value)} required /></Field><button className="secondary">Change passphrase</button></form></section>
    <section><h3>Delete account</h3><p>This erases your counterpart, memories and conversations from this device. It cannot be undone.</p><form className="stack tight" onSubmit={(e) => { e.preventDefault(); void attempt(async () => { await store.deleteAccount(d); go(''); }); }}><Field label="Passphrase, to confirm"><input type="password" autoComplete="current-password" value={d} onChange={(e) => setD(e.target.value)} required /></Field><button className="danger solid" disabled={!d}>Delete my account</button></form></section>
    {msg && <p role="status" className={msg.ok ? 'good' : 'bad'}>{msg.t}</p>}
    <section><h3>Credits</h3><p className="sub">The character is built from MakeHuman and MPFB assets, released under CC0. It does not depict a real person.</p></section>
  </div>;
}

function ActivityPage() { const { activity } = useApp(); return <><p className="lead">What happened in this account, on this device.</p><ol className="activity">{activity.map((a) => <li key={a.id}><span>{a.what}</span><time>{new Date(a.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</time></li>)}</ol></>; }
