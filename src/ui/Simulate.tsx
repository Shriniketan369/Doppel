import { useRef, useState } from 'react';
import { aiReady, ModelError } from '../core/ai/provider';
import { LENSES } from '../core/simulate';
import { store, useApp } from '../core/store';
import type { Conversation, Lens } from '../core/types';
import { Confirm, Field, go, Icon, when } from './bits';

export function Simulate() {
  const s = useApp(), [q, setQ] = useState(''), [opts, setOpts] = useState(['', '']), [lens, setLens] = useState<Lens>('compare'), [busy, setBusy] = useState(false), [error, setError] = useState(''), [open, setOpen] = useState<string | null>(null), abort = useRef<AbortController | null>(null);
  const past = s.conversations.filter((c) => c.simulation), shown = past.find((c) => c.id === open), ready = aiReady(s.settings.ai);
  const run = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true); const a = (abort.current = new AbortController());
    try { setOpen((await store.simulate(q.trim(), lens === 'compare' ? opts.map((o) => o.trim()).filter(Boolean) : [], lens, a.signal)).id); }
    catch (x) { if (!a.signal.aborted) setError(x instanceof ModelError ? x.message : 'The simulation did not finish. Try again.'); } finally { setBusy(false); }
  };
  if (shown) return <Result c={shown} back={() => setOpen(null)} />;
  return <main className="page"><div className="column">
    <h1>What if?</h1><p className="lead">Explore a decision before you make it. Results are speculation based on what you have shared.</p>
    {!ready && <div className="note"><p>Simulations need a language model.</p><button className="secondary" onClick={() => go('library/model')}>Connect a model</button></div>}
    <form className="stack" onSubmit={run}>
      <fieldset className="lenses"><legend className="label">Approach</legend>{(Object.keys(LENSES) as Lens[]).map((l) => <label key={l}><input type="radio" name="lens" checked={lens === l} onChange={() => setLens(l)} /><span>{LENSES[l].name}<small>{LENSES[l].hint}</small></span></label>)}</fieldset>
      <Field label="The situation"><textarea rows={4} maxLength={1500} required value={q} placeholder="I have been offered a job in another city, and I have two weeks to decide." onChange={(e) => setQ(e.target.value)} /></Field>
      {lens === 'compare' && <div className="grid2">{opts.map((o, i) => <Field key={i} label={`Option ${i + 1} (optional)`}><input value={o} maxLength={300} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? e.target.value : x)))} /></Field>)}</div>}
      <div className="actions"><button className="violet" disabled={!ready || busy || !q.trim()}>{busy ? 'Exploring' : 'Run simulation'}</button>{lens === 'compare' && opts.length < 3 && <button type="button" className="quiet" onClick={() => setOpts([...opts, ''])}>Add an option</button>}{busy && <button type="button" className="quiet" onClick={() => abort.current?.abort()}>Cancel</button>}</div>
      {busy && <p role="status" className="sub">Working through the paths. This can take up to a minute.</p>}{error && <p className="bad" role="alert">{error}</p>}
    </form>
    {past.length > 0 && <section><h2>Earlier simulations</h2>{past.map((c) => <article className="row" key={c.id}><button className="rowlink" onClick={() => setOpen(c.id)}><strong>{c.simulation!.question}</strong><span>{LENSES[c.simulation!.lens].name}, {when(c.createdAt)}</span></button><Confirm ask="Delete this?" onYes={() => store.deleteConversation(c.id)}>Delete</Confirm></article>)}</section>}
  </div></main>;
}

function Result({ c, back }: { c: Conversation; back: () => void }) {
  const { memories } = useApp(), sim = c.simulation!, r = sim.result, known = r.knownMemoryIds.map((id) => memories.find((m) => m.id === id)).filter((m) => !!m);
  return <main className="page"><div className="column broad"><button className="quiet backlink" onClick={back}><Icon name="back" />Simulations</button>
    <h1 className="small">{sim.question}</h1><p className="spec">Speculation, not a prediction.</p><p className="lead">{r.summary}</p>
    <div className="branches">{r.branches.map((b, i) => <article key={i}><h2>{b.title}</h2><dl>{([['Soon', b.soon], ['Later', b.later], ['Gain', b.gain], ['Cost', b.cost]] as const).filter(([, t]) => t).map(([k, t]) => <div key={k}><dt>{k}</dt><dd>{t}</dd></div>)}</dl>{b.hinge && <p className="hinge"><span>Hinges on</span>{b.hinge}</p>}</article>)}</div>
    <div className="grid2 top0"><section><h3>What you have told me</h3>{known.length ? <ul className="known">{known.map((m) => <li key={m.id}>{m.text}{m.kind === 'inferred' && <em> (inferred)</em>}</li>)}</ul> : <p className="sub">No memories shaped this result.</p>}</section>
      <section><h3>What I assumed</h3>{r.assumptions.length ? <ul className="assumed">{r.assumptions.map((a) => <li key={a}>{a}</li>)}</ul> : <p className="sub">The model listed no assumptions, so read this with extra care.</p>}</section></div>
    {r.questions.length > 0 && <section><h3>Questions that would sharpen this</h3><ul>{r.questions.map((x) => <li key={x}>{x}</li>)}</ul></section>}
    <div className="actions"><button className="violet" onClick={() => { store.open(c.id); go(''); }}>Talk it through</button></div></div></main>;
}
