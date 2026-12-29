import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Counterpart, type Framing } from '../avatar/Counterpart';

type Status = { kind: 'loading'; share: number } | { kind: 'ready' } | { kind: 'failed'; why: string };
let status: Status = { kind: 'loading', share: 0 }; const subs = new Set<() => void>();
const setStatus = (s: Status) => { status = s; subs.forEach((f) => f()); };
export const useStageStatus = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => status);

/** The live figure, or null while it loads or when 3D is unavailable. Everything else keeps working without it. */
export const stage: { figure: Counterpart | null; framing: Framing } = { figure: null, framing: { right: 0, bottom: 0 } };
export function frame(f: Framing, instant = false) { stage.framing = f; stage.figure?.setFraming(f, instant); }

export function Stage({ onReady, paused }: { onReady: () => void; paused: boolean }) {
  const host = useRef<HTMLDivElement>(null), ready = useRef(onReady); ready.current = onReady;
  useEffect(() => {
    let figure: Counterpart | null = null, gone = false;
    const canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true'); host.current!.append(canvas);
    const fail = (why: string) => { figure?.dispose(); figure = null; stage.figure = null; canvas.remove(); if (!gone) setStatus({ kind: 'failed', why }); };
    setStatus({ kind: 'loading', share: 0 });
    try {
      figure = new Counterpart(canvas); figure.onLost = () => fail('The graphics processor stopped. Reload the page to bring your counterpart back.');
      figure.load((share) => !gone && setStatus({ kind: 'loading', share })).then(() => {
        if (gone || !figure) return; stage.figure = figure; figure.setFraming(stage.framing, true); ready.current(); figure.start(); setStatus({ kind: 'ready' });
      }).catch((e) => { console.error(e); fail('Your counterpart could not be loaded. Check your connection, then reload the page.'); });
    } catch { fail('This browser cannot show 3D graphics. You can still talk by text and voice.'); }
    return () => { gone = true; figure?.dispose(); if (stage.figure === figure) stage.figure = null; canvas.remove(); };
  }, []);
  useEffect(() => { if (paused) stage.figure?.pause(); else stage.figure?.start(); }, [paused]);
  const s = useStageStatus();
  return <div className={'stage ' + s.kind} hidden={paused}><div className="stage-host" ref={host} />
    {s.kind === 'loading' && <div className="stage-note" role="status"><div className="bar"><i style={{ transform: `scaleX(${s.share})` }} /></div>Loading your counterpart</div>}
    {s.kind === 'failed' && <div className="stage-note" role="alert">{s.why}</div>}</div>;
}
