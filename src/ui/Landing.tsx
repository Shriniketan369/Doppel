import { useState } from 'react';
import { store, useApp } from '../core/store';
import type { AccountRow } from '../core/vault';
import { Field, useMedia } from './bits';
import { useFrame } from './App';

type View = 'hello' | 'create' | 'unlock' | 'restore';
export function Landing() {
  const { accounts } = useApp(), [view, setView] = useState<View>('hello'), [row, setRow] = useState<AccountRow | null>(null), narrow = useMedia('(max-width: 820px)');
  useFrame(narrow ? 0 : 0.34, narrow ? (view === 'hello' ? 0.42 : 0.62) : 0);
  const unlock = (a: AccountRow) => { setRow(a); setView('unlock'); };
  return <main className="landing">
    {view === 'hello' ? <div className="hello"><h1>Meet your other self.</h1><p>Doppel is a digital counterpart that you create, teach and talk with. It speaks from what you choose to share.</p>
      {accounts.length > 0 && <div className="accounts">{accounts.map((a) => <button key={a.id} className="primary" onClick={() => unlock(a)}>Continue as {a.name}</button>)}</div>}
      <div className="actions"><button className={accounts.length ? 'secondary' : 'primary'} onClick={() => setView('create')}>{accounts.length ? 'New account' : 'Create your Doppel'}</button><button className="quiet" onClick={() => setView('restore')}>Restore a backup</button></div>
      <p className="fine">Your counterpart is an AI-generated representation. Your account is encrypted and stays on this device.</p></div>
      : <AuthForm view={view} row={row} back={() => setView('hello')} />}
  </main>;
}

function AuthForm({ view, row, back }: { view: View; row: AccountRow | null; back: () => void }) {
  const [name, setName] = useState(''), [pass, setPass] = useState(''), [again, setAgain] = useState(''), [adult, setAdult] = useState(false), [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); if (view === 'create' && pass !== again) { setError('The two passphrases are different.'); return; } setBusy(true);
    try { if (view === 'create') await store.createAccount(name, pass); else if (view === 'unlock') await store.unlock(row!, pass); else { if (!file) throw new Error('Choose a backup file.'); await store.restoreBackup(await file.text(), pass); } }
    catch (x) { setError((x as Error).message || 'That did not work. Try again.'); setBusy(false); }
  };
  return <form className="hello auth stack" onSubmit={submit}><h1 className="small">{view === 'create' ? 'Create your account' : view === 'unlock' ? `Welcome back, ${row!.name}` : 'Restore a backup'}</h1>
    {view === 'create' && <Field label="Account name"><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" maxLength={80} required autoFocus /></Field>}
    {view === 'restore' && <Field label="Backup file"><input type="file" accept=".json,application/json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required /></Field>}
    <Field label="Passphrase" hint={view === 'create' ? 'At least 10 characters. It encrypts everything, and nobody can reset it for you.' : view === 'restore' ? 'The one in use when the backup was made.' : undefined}><input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete={view === 'create' ? 'new-password' : 'current-password'} minLength={view === 'create' ? 10 : undefined} required autoFocus={view === 'unlock'} /></Field>
    {view === 'create' && <><Field label="Passphrase again"><input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" required /></Field>
      <label className="check"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} required /><span>I am 18 or older, and I understand that my counterpart is AI-generated and not a real person.</span></label></>}
    {error && <p className="bad" role="alert">{error}</p>}
    <div className="actions"><button className="primary" disabled={busy}>{busy ? (view === 'create' ? 'Creating' : 'Opening') : view === 'create' ? 'Create account' : view === 'unlock' ? 'Unlock' : 'Restore'}</button><button type="button" className="quiet" onClick={back}>Back</button></div></form>;
}
