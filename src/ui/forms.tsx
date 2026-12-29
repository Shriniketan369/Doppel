import { useEffect, useState } from 'react';
import { EYES, HAIR_STYLES, HAIRS, OUTFITS, PRESETS, SKINS, SLIDERS, type HairStyle, type Look, type SliderId } from '../avatar/look';
import { aiReady, CLAUDE_MODELS, ModelError } from '../core/ai/provider';
import { device, deviceSupport, suggestedModel, useDevice } from '../core/ai/device';
import { DEVICE_MODELS } from '../core/ai/device-models';
import { store, useApp } from '../core/store';
import { TRAITS, uid, type AiSettings, type Identity, type TraitId } from '../core/types';
import { canSpeak, voices } from '../voice/speaker';
import { Confirm, Field, Icon, Slider, Tags, Toggle } from './bits';
import { stage } from './stage';
import { useVoice, voice } from './voice';

function Swatches({ label, colors, value, onChange }: { label: string; colors: string[]; value: string; onChange: (c: string) => void }) {
  return <fieldset className="swatches"><legend className="label">{label}</legend>{colors.map((c, i) => <label key={c} style={{ background: c }}><input type="radio" name={label} checked={value === c} aria-label={`${label} ${i + 1} of ${colors.length}`} onChange={() => onChange(c)} /></label>)}
    <label className="custom" title="Any colour"><input type="color" aria-label={`${label}, any colour`} value={value} onChange={(e) => onChange(e.target.value)} /></label></fieldset>;
}

export function LookEditor() {
  const { settings } = useApp(), l = settings.look, set = (p: Partial<Look>) => store.setSettings({ look: { ...l, ...p } });
  const same = (a: Look) => JSON.stringify(a) === JSON.stringify(l);
  return <div className="stack">
    <fieldset className="presets"><legend className="label">Start from</legend>{PRESETS.map((p, i) => <button type="button" key={p.name} aria-pressed={same(p.look)} aria-label={`Starting point ${i + 1}`} onClick={() => set(structuredClone(p.look))}><i style={{ background: p.look.skin }} /><i style={{ background: p.look.hair }} />{i + 1}</button>)}</fieldset>
    <Slider label="Bone structure" ends={['Softer', 'Broader']} min={0} max={1} value={l.structure} onChange={(v) => set({ structure: v })} />
    <Slider label="Age" ends={['Younger adult', 'Older']} min={0} max={1} value={l.age} onChange={(v) => set({ age: v })} />
    <Slider label="Build" ends={['Lean', 'Full']} value={l.build} onChange={(v) => set({ build: v })} />
    <Swatches label="Skin" colors={SKINS} value={l.skin} onChange={(skin) => set({ skin })} />
    <fieldset className="chips"><legend className="label">Hair</legend>{(Object.keys(HAIR_STYLES) as HairStyle[]).map((h) => <button type="button" key={h} aria-pressed={l.hairStyle === h} onClick={() => set({ hairStyle: h })}>{HAIR_STYLES[h]}</button>)}</fieldset>
    <Swatches label="Hair colour" colors={HAIRS} value={l.hair} onChange={(hair) => set({ hair })} />
    <Slider label="Beard" ends={['Clean shaven', 'Beard']} min={0} max={1} value={l.beard} onChange={(v) => set({ beard: v })} />
    <Swatches label="Eyes" colors={EYES} value={l.eyes} onChange={(eyes) => set({ eyes })} />
    <Swatches label="Clothing" colors={OUTFITS} value={l.outfit} onChange={(outfit) => set({ outfit })} />
    <details><summary>Shape the face<Icon name="chevron" /></summary><div className="grid2">
      {(Object.keys(SLIDERS) as SliderId[]).map((s) => <Slider key={s} label={SLIDERS[s]} value={l.face[s] ?? 0} onChange={(v) => set({ face: { ...l.face, [s]: v } })} />)}
      <Slider label="African features" min={0} max={1} value={l.african} onChange={(v) => set({ african: v })} /><Slider label="East Asian features" min={0} max={1} value={l.asian} onChange={(v) => set({ asian: v })} />
    </div><button type="button" className="quiet" onClick={() => set({ face: {} })}>Reset face shape</button></details>
  </div>;
}

export function TraitEditor() {
  const { identity } = useApp();
  return <div className="stack">{(Object.keys(TRAITS) as TraitId[]).map((t) => <Slider key={t} label={t} ends={TRAITS[t]} value={identity.traits[t]} onChange={(v) => store.setIdentity({ traits: { ...identity.traits, [t]: v } })} />)}</div>;
}

export function NameFields() {
  const { identity: i } = useApp(), set = (p: Partial<Identity>) => store.setIdentity(p);
  return <div className="grid2"><Field label="Your counterpart's name"><input value={i.name} maxLength={60} placeholder="Doppel" onChange={(e) => set({ name: e.target.value })} /></Field><Field label="What should it call you?"><input value={i.callMe} maxLength={60} autoComplete="given-name" onChange={(e) => set({ callMe: e.target.value })} /></Field></div>;
}

export function IdentityEditor() {
  const { identity: i } = useApp(), set = (p: Partial<Identity>) => store.setIdentity(p), [d, setD] = useState({ title: '', text: '' });
  return <div className="stack wide">
    <NameFields />
    <Field label="About you" hint="A few sentences in your own words. Your counterpart treats this as fact."><textarea rows={4} maxLength={1500} value={i.about} onChange={(e) => set({ about: e.target.value })} /></Field>
    <section><h3>Manner</h3><p className="sub">How it speaks with you.</p><TraitEditor /></section>
    <Tags label="Interests" hint="Add and press Enter" value={i.interests} onChange={(interests) => set({ interests })} />
    <Tags label="Knows about" hint="Subjects you know well" value={i.knowledge} onChange={(knowledge) => set({ knowledge })} />
    <Tags label="Values" hint="What matters to you" value={i.values} onChange={(values) => set({ values })} />
    <section><h3>Experiences</h3><p className="sub">Moments that shaped you, told the way you would tell them.</p>
      {i.experiences.map((x) => <article className="row" key={x.id}><div><strong>{x.title}</strong><p>{x.text}</p></div><Confirm ask="Delete this?" onYes={() => set({ experiences: i.experiences.filter((y) => y.id !== x.id) })}>Delete</Confirm></article>)}
      <form className="stack tight" onSubmit={(e) => { e.preventDefault(); if (d.title.trim() && d.text.trim()) { set({ experiences: [...i.experiences, { id: uid(), title: d.title.trim(), text: d.text.trim() }] }); setD({ title: '', text: '' }); } }}>
        <Field label="Title"><input value={d.title} maxLength={80} onChange={(e) => setD({ ...d, title: e.target.value })} /></Field><Field label="What happened"><textarea rows={3} maxLength={500} value={d.text} onChange={(e) => setD({ ...d, text: e.target.value })} /></Field>
        <button className="secondary" disabled={!d.title.trim() || !d.text.trim()}>Add experience</button></form></section>
    <Field label="Instructions" hint="Anything it should always do."><textarea rows={3} maxLength={1200} value={i.instructions} onChange={(e) => set({ instructions: e.target.value })} /></Field>
    <Field label="Leave alone" hint="Subjects it should not bring up."><textarea rows={2} maxLength={400} value={i.avoid} onChange={(e) => set({ avoid: e.target.value })} /></Field>
  </div>;
}

const PROVIDERS = [['device', 'Free, on this computer'], ['anthropic', 'Claude'], ['compatible', 'OpenAI-compatible']] as const;
export function ModelForm({ onDone }: { onDone?: () => void }) {
  const { settings } = useApp(), [p, setP] = useState<NonNullable<AiSettings['provider']>>(settings.ai.provider ?? 'device');
  return <div className="stack">
    <fieldset className="chips"><legend className="label">Model</legend>{PROVIDERS.map(([id, n]) => <button key={id} type="button" aria-pressed={p === id} onClick={() => setP(id)}>{n}</button>)}</fieldset>
    {p === 'device' ? <DeviceForm onDone={onDone} /> : <KeyForm key={p} provider={p} onDone={onDone} />}
  </div>;
}

function DeviceForm({ onDone }: { onDone?: () => void }) {
  const { settings } = useApp(), d = useDevice(), using = settings.ai.provider === 'device', [model, setModel] = useState<string>(using ? settings.ai.model : suggestedModel);
  const [support, setSupport] = useState<Awaited<ReturnType<typeof deviceSupport>> | null>(null), [st, setSt] = useState<{ ok?: boolean; msg?: string }>({});
  useEffect(() => { void deviceSupport().then(setSupport); }, []);
  const busy = d.phase === 'loading', list = support && support.ok && !support.f16 ? DEVICE_MODELS.filter((m) => m.id === 'Qwen3.5-2B') : DEVICE_MODELS, pick = list.some((m) => m.id === model) ? model : list[0].id, current = using && settings.ai.model === pick;
  const start = async () => {
    setSt({}); try { await store.useDeviceModel(pick); setSt({ ok: true, msg: 'Ready. It runs on this computer.' }); onDone?.(); }
    catch (x) { if (device.state.phase !== 'loading') setSt({ msg: x instanceof ModelError ? x.message : 'The download did not finish. Try again.' }); }
  };
  return <div className="stack">
    <p className="sub">No key, no account and no cost. The model downloads once, then runs here, and what you write to it never leaves this computer. Speaking still uses your browser's own speech service. The model is much smaller than Claude, so expect simpler answers and more mistakes.</p>
    {support && !support.ok ? <p className="bad" role="alert">{support.why}</p> : <>
      <fieldset className="options" disabled={busy}><legend className="label">Size</legend>{list.map((m) => <label key={m.id}><input type="radio" name="device-model" checked={pick === m.id} onChange={() => { setModel(m.id); setSt({}); }} /><span>{m.name}<small>{m.note}</small></span></label>)}</fieldset>
      {busy && <div className="stack tight" role="status"><progress value={d.progress} aria-label="Progress" /><p className="hint">{d.downloading ? `Downloading, ${Math.round(d.progress * 100)}%${d.mb ? ` (${d.mb} MB)` : ''}. Keep this tab open.` : `Waking up, ${Math.round(d.progress * 100)}%.`}</p></div>}
      <div className="actions">{busy ? <button type="button" className="secondary" onClick={() => device.release()}>Cancel</button> : <button type="button" className="primary" disabled={!support || (current && d.phase === 'ready')} onClick={() => void start()}>{current ? (d.phase === 'ready' ? 'In use' : 'Start') : 'Download and use'}</button>}
        {using && !busy && <Confirm ask="Delete the downloaded model?" onYes={() => { const m = settings.ai.model; store.setSettings({ ai: { provider: null, model: '', key: '', baseUrl: '' } }); store.log('Free model deleted'); void device.remove(m).then(() => setSt({ ok: true, msg: 'The model was deleted.' }), () => setSt({ msg: 'The files could not be deleted. Clearing this site\'s data in the browser removes them.' })); }}>Delete model</Confirm>}</div>
      <p className="hint">The files come from Hugging Face, which sees your internet address when they download. Model: Qwen3.5 by Alibaba, Apache 2.0 licence.</p></>}
    {st.msg && <p role="status" className={st.ok ? 'good' : 'bad'}>{st.msg}</p>}
  </div>;
}

function KeyForm({ provider, onDone }: { provider: 'anthropic' | 'compatible'; onDone?: () => void }) {
  const { settings, profile } = useApp(), [d, setD] = useState<AiSettings>(() => (settings.ai.provider === provider ? settings.ai : { provider, model: provider === 'anthropic' ? CLAUDE_MODELS[0].id : '', key: '', baseUrl: '' }));
  const [st, setSt] = useState<{ busy?: boolean; ok?: boolean; msg?: string }>({}), [agree, setAgree] = useState(!!profile.consents.model);
  const claude = d.provider === 'anthropic', set = (p: Partial<AiSettings>) => { setD({ ...d, ...p }); setSt({}); };
  const test = async (e: React.FormEvent) => {
    e.preventDefault(); let ai = { ...d, key: d.key.trim(), baseUrl: d.baseUrl.trim(), model: d.model.trim() };
    if (!claude) { try { const u = new URL(ai.baseUrl); if (u.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(u.hostname)) throw 0; ai = { ...ai, baseUrl: u.href.replace(/\/$/, '') }; } catch { setSt({ msg: 'Enter a full https address, or http://localhost for a program on this computer.' }); return; } }
    if (!profile.consents.model) store.consent('model'); setSt({ busy: true });
    try { await store.testModel(ai); store.setSettings({ ai }); store.log('Language model connected'); setSt({ ok: true, msg: 'Connected. The model answered.' }); device.release(); onDone?.(); }
    catch (x) { setSt({ msg: x instanceof ModelError ? x.message : 'The test did not finish. Try again.' }); }
  };
  return <form className="stack" onSubmit={test}>
    {claude ? <fieldset className="options"><legend className="label">Model</legend>{CLAUDE_MODELS.map((m) => <label key={m.id}><input type="radio" name="model" checked={d.model === m.id} onChange={() => set({ model: m.id })} /><span>{m.name}<small>{m.note}</small></span></label>)}</fieldset>
      : <><Field label="Address" hint="For example https://api.openai.com/v1, or http://localhost:11434/v1 for Ollama. The service must allow calls from web pages."><input value={d.baseUrl} inputMode="url" onChange={(e) => set({ baseUrl: e.target.value })} required /></Field><Field label="Model name"><input value={d.model} onChange={(e) => set({ model: e.target.value })} required /></Field></>}
    <Field label="API key" hint={claude ? <>Create one in the <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">Claude Console</a>. Your account there is billed for use, so set a spending limit.</> : 'Leave empty if the service needs none.'}><input type="password" autoComplete="off" value={d.key} onChange={(e) => set({ key: e.target.value })} required={claude} /></Field>
    <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I agree that my messages, profile and relevant memories go to this provider when I talk or run a simulation. The key is encrypted on this device.</span></label>
    <div className="actions"><button className="primary" disabled={!agree || st.busy}>{st.busy ? 'Testing' : 'Test and save'}</button>{settings.ai.provider === provider && aiReady(settings.ai) && <Confirm ask="Remove the key?" onYes={() => { store.setSettings({ ai: { provider: null, model: '', key: '', baseUrl: '' } }); store.log('Language model removed'); setD({ ...d, key: '' }); setSt({}); }}>Remove key</Confirm>}</div>
    {st.msg && <p role="status" className={st.ok ? 'good' : 'bad'}>{st.msg}</p>}
  </form>;
}

const LANGS = [['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['en-IN', 'English (India)'], ['en-AU', 'English (Australia)']];
export function VoiceForm() {
  const { settings, identity } = useApp(), v = settings.voice, [list, setList] = useState<SpeechSynthesisVoice[]>([]), s = useVoice();
  const set = (p: Partial<typeof v>) => store.setSettings({ voice: { ...v, ...p } });
  useEffect(() => { void voices().then((x) => setList(x.filter((y) => y.lang.startsWith('en')))); return () => voice.silence(); }, []);
  return <div className="stack">
    {!canSpeak() && <p className="bad">This browser cannot speak aloud.</p>}
    <Field label="Voice" hint={list.length ? 'These voices come with your browser and system. Names with "Natural" or "Google" usually sound best.' : 'No English voices were reported by this browser. The system default is used.'}><select value={v.uri} onChange={(e) => set({ uri: e.target.value })}><option value="">System default</option>{list.map((x) => <option key={x.voiceURI} value={x.voiceURI}>{x.name}{x.localService ? '' : ' (online)'}</option>)}</select></Field>
    <Slider label="Speed" ends={['Slower', 'Faster']} min={0.7} max={1.4} value={v.rate} onChange={(rate) => set({ rate })} /><Slider label="Pitch" ends={['Lower', 'Higher']} min={0.6} max={1.4} value={v.pitch} onChange={(pitch) => set({ pitch })} />
    <div className="actions"><button type="button" className="secondary" disabled={!canSpeak()} onClick={() => (s.phase === 'speaking' ? voice.silence() : voice.sample(`Hello${identity.callMe ? ' ' + identity.callMe : ''}. This is how I sound.`))}>{s.phase === 'speaking' ? 'Stop' : 'Hear it'}</button></div>{s.error && <p className="bad" role="alert">{s.error}</p>}
    <Field label="I speak"><select value={v.lang} onChange={(e) => set({ lang: e.target.value })}>{LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></Field>
    <Toggle label="Read typed replies aloud" on={v.readAloud} onChange={(readAloud) => set({ readAloud })} />
    <Toggle label="Interrupt by speaking" hint="Use headphones. Without them it may hear itself and stop." on={v.interrupt} onChange={(interrupt) => set({ interrupt })} />
  </div>;
}
export const preview = (l: Look) => stage.figure?.setLook(l);
