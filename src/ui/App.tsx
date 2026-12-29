import { useEffect, useState } from 'react';
import { store, useApp } from '../core/store';
import { DEFAULT_LOOK } from '../avatar/look';
import { go, Icon, useHash } from './bits';
import { frame, Stage, stage, useStageStatus } from './stage';
import { Landing } from './Landing';
import { Onboarding } from './Onboarding';
import { Presence } from './Presence';
import { Simulate } from './Simulate';
import { Library } from './Library';

export function App() {
  const s = useApp(), path = useHash(), [guest, setGuest] = useState<'realistic' | 'holographic'>('realistic'), status = useStageStatus();
  const signedIn = s.phase === 'in', look = signedIn ? s.settings.look : DEFAULT_LOOK, mode = signedIn ? s.settings.mode : guest;
  const onboarding = signedIn && !s.profile.onboarded, area = onboarding ? 'onboarding' : path.split('/')[0] || 'presence', page = path.split('/')[1] || '';
  const showsFigure = !signedIn || onboarding || area === 'presence' || (area === 'library' && page === 'appearance');
  useEffect(() => { stage.figure?.setLook(look); }, [look]);
  useEffect(() => { stage.figure?.setMode(mode); }, [mode]);
  useEffect(() => { document.title = signedIn && s.identity.name ? `${s.identity.name} · Doppel` : 'Doppel'; }, [signedIn, s.identity.name]);
  const setMode = (m: 'realistic' | 'holographic') => (signedIn ? store.setSettings({ mode: m }) : setGuest(m));
  const modes = status.kind !== 'failed' && <div className="modes" role="radiogroup" aria-label="Appearance">{(['realistic', 'holographic'] as const).map((m) => <button key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)}>{m === 'realistic' ? 'Realistic' : 'Holographic'}</button>)}</div>;
  return <>
    <Stage paused={!showsFigure} onReady={() => { stage.figure!.setLook(look); stage.figure!.setMode(mode, false); }} />
    <header className="top"><a className="mark" href="#/" aria-label="Doppel, home">Doppel</a>
      {signedIn && !onboarding && <nav aria-label="Main"><a href="#/" aria-current={area === 'presence' ? 'page' : undefined}>Talk</a><a href="#/simulate" aria-current={area === 'simulate' ? 'page' : undefined}>Simulate</a><a href="#/library" aria-current={area === 'library' ? 'page' : undefined}>Library</a></nav>}
      <span className="gap" />{showsFigure && modes}{signedIn && !onboarding && <button className="quiet lock" onClick={() => { void store.lock(); go(''); }}>Lock</button>}</header>
    {s.saveFailed && <div className="alert" role="alert">Changes are not being saved. This device may be out of space. Download a backup from Library, Privacy.</div>}
    {s.phase === 'out' && <Landing />}
    {onboarding && <Onboarding />}
    {signedIn && !onboarding && (area === 'simulate' ? <Simulate /> : area === 'library' ? <Library page={page} /> : <Presence />)}
    {s.notice && <div className="toast" role="status">{s.notice}<button className="iconbtn" aria-label="Dismiss" onClick={() => store.notify('')}><Icon name="close" /></button></div>}
  </>;
}
export const useFrame = (right: number, bottom: number, close = false) => useEffect(() => { frame({ right, bottom, close, top: right ? 0 : 0.115 }); }, [right, bottom, close]);
