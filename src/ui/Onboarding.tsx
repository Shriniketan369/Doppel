import { useState } from 'react';
import { store, useApp } from '../core/store';
import { aiReady } from '../core/ai/provider';
import { Field, useMedia } from './bits';
import { useFrame } from './App';
import { LookEditor, ModelForm, NameFields, TraitEditor } from './forms';

const STEPS = ['Appearance', 'Identity', 'Mind'];
export function Onboarding() {
  const s = useApp(), [n, setN] = useState(0), [mem, setMem] = useState(''), narrow = useMedia('(max-width: 820px)');
  useFrame(narrow ? 0 : 0.4, narrow ? 0.56 : 0, n === 0);
  const finish = () => { store.setProfile({ onboarded: true }); location.hash = '/'; };
  const next = () => { if (n === 1 && mem.trim()) { store.addMemory({ text: mem, category: 'About me' }); setMem(''); } setN(n + 1); };
  return <main className="panel setup" key={n}><ol className="steps" aria-label="Setup progress">{STEPS.map((x, i) => <li key={x} aria-current={i === n ? 'step' : undefined} className={i < n ? 'done' : ''}>{x}</li>)}</ol>
    <div className="scroll">
      {n === 0 && <><h1 className="small">Shape your counterpart</h1><p className="sub">It can look like you, or not at all. You can change this whenever you like.</p><LookEditor /></>}
      {n === 1 && <><h1 className="small">Give it a character</h1><p className="sub">Only what you write here is used.</p><div className="stack"><NameFields /><Field label="About you" hint="A few sentences are enough to begin."><textarea rows={3} maxLength={1500} value={s.identity.about} onChange={(e) => store.setIdentity({ about: e.target.value })} /></Field><Field label="One thing to remember (optional)" hint="This becomes its first memory."><input value={mem} maxLength={400} onChange={(e) => setMem(e.target.value)} /></Field><TraitEditor /></div></>}
      {n === 2 && <><h1 className="small">Connect a mind</h1><p className="sub">Your counterpart thinks with a language model of your choice, using your own key. Doppel has no server in between.</p><ModelForm onDone={finish} /></>}
    </div>
    <footer className="actions">{n > 0 && <button className="quiet" onClick={() => setN(n - 1)}>Back</button>}<span className="gap" />{n < 2 ? <button className="primary" onClick={next}>Continue</button> : !aiReady(s.settings.ai) && <button className="quiet" onClick={finish}>Connect later</button>}</footer></main>;
}
