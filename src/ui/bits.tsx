import { cloneElement, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';

const PATHS = {
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3', send: 'M12 19V5M6 11l6-6 6 6', stop: 'M7 7h10v10H7z', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6 6 18',
  pin: 'M9 4h6l-1 6 3 3H7l3-3-1-6ZM12 13v7', check: 'M5 12.5l4.5 4.5L19 7.5', back: 'M14 6l-6 6 6 6', sound: 'M5 10v4h3l4 4V6L8 10H5ZM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11', mute: 'M5 10v4h3l4 4V6L8 10H5ZM16 10l4 4M20 10l-4 4', chevron: 'M6 9l6 6 6-6',
} as const;
export const Icon = ({ name }: { name: keyof typeof PATHS }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;

export function useHash() {
  const h = useSyncExternalStore((f) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, () => location.hash);
  return h.replace(/^#\/?/, '');
}
export const go = (p: string) => { location.hash = '/' + p; };
export function useMedia(q: string) { return useSyncExternalStore((f) => { const m = matchMedia(q); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, () => matchMedia(q).matches); }

/** A destructive action asks once more, in place. */
export function Confirm({ children, ask, yes: yesLabel = 'Delete', no: noLabel = 'Keep', onYes, className = 'quiet danger' }: { yes?: string; no?: string; children: ReactNode; ask: string; onYes: () => void; className?: string }) {
  const [on, set] = useState(false); const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (on) yes.current?.focus(); }, [on]);
  if (!on) return <button type="button" className={className} onClick={() => set(true)}>{children}</button>;
  return <span className="confirm" role="group" aria-label={ask}><span>{ask}</span><button ref={yes} type="button" className="danger solid" onClick={() => { set(false); onYes(); }}>{yesLabel}</button><button type="button" className="quiet" onClick={() => set(false)}>{noLabel}</button></span>;
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactElement<{ id?: string; 'aria-describedby'?: string }> }) {
  const id = useId();
  return <div className="field"><label className="label" htmlFor={id}>{label}</label>{cloneElement(children, { id, ...(hint ? { 'aria-describedby': id + 'h' } : {}) })}{hint && <span className="hint" id={id + 'h'}>{hint}</span>}</div>;
}

export function Slider({ label, ends, value, min = -1, max = 1, step = 0.05, onChange }: { label: string; ends?: readonly [string, string]; value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void }) {
  const p = ((value - min) / (max - min)) * 100;
  return <label className="slider">{ends ? <span className="ends"><span>{ends[0]}</span><span>{ends[1]}</span></span> : <span className="label">{label}</span>}
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value} style={{ '--p': p + '%' } as React.CSSProperties} onChange={(e) => onChange(+e.target.value)} /></label>;
}
export function Toggle({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return <label className="toggle"><span><span className="label">{label}</span>{hint && <span className="hint">{hint}</span>}</span><input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} /></label>;
}
export function Tags({ label, hint, value, onChange }: { label: string; hint: string; value: string[]; onChange: (v: string[]) => void }) {
  const [t, set] = useState(''); const add = () => { const n = t.split(',').map((x) => x.trim()).filter((x) => x && !value.includes(x)); if (n.length) onChange([...value, ...n]); set(''); };
  return <div className="field"><span className="label" id={'t-' + label}>{label}</span><div className="tags">{value.map((v) => <span className="tag" key={v}>{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))}><Icon name="close" /></button></span>)}
    <input aria-labelledby={'t-' + label} value={t} placeholder={hint} onChange={(e) => set(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } else if (e.key === 'Backspace' && !t && value.length) onChange(value.slice(0, -1)); }} /></div></div>;
}
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const r = useRef<HTMLDialogElement>(null); useEffect(() => { const d = r.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={r} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}><h2>{title}</h2>{children}</dialog>;
}
export const when = (t: number) => { const d = new Date(t), today = new Date().toDateString() === d.toDateString(); return today ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }); };
export function download(name: string, data: unknown) { const u = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
