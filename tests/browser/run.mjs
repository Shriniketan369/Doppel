// End-to-end checks against the production build, served from a sub-path as GitHub Pages does.
// Usage: npm run build && npm run test:browser   (CHROME=/path/to/chrome to choose a browser)
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname } from 'node:path';
import { chromium } from 'playwright-core';
import { mockModel } from './mock-model.mjs';

const only = process.argv[2], PORT = 5300 + (process.pid % 300), MOCK = PORT + 400, OUT = new URL('./out/', import.meta.url).pathname, DIST = new URL('../../dist/', import.meta.url).pathname;
await mkdir(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const web = createServer(async (q, r) => { const p = q.url.split('?')[0]; if (p.startsWith('/model/') && process.env.MODEL_DIR) { try { const b = await readFile(process.env.MODEL_DIR + '/' + p.slice(7).replace(/[^\w.-]/g, '')); r.writeHead(200, { 'access-control-allow-origin': '*', 'content-length': b.length }); return r.end(b); } catch { r.writeHead(404, { 'access-control-allow-origin': '*' }); return r.end(); } } if (!p.startsWith('/doppel/')) { r.writeHead(404); return r.end(); } const f = p.slice(8) || 'index.html'; try { const b = await readFile(DIST + f); r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'content-length': b.length }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
const model = mockModel(MOCK), URL0 = `http://localhost:${PORT}/doppel/`, PASS = 'correct horse battery';
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
let failed = 0; const problems = [];
const ok = (name, v) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) failed++; };

async function open(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, ...opts }), p = await ctx.newPage(); p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => problems.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/status of (401|503)/.test(m.text())) problems.push(m.text().slice(0, 300)); });
  await p.goto(URL0); return { ctx, p };
}
const shot = (p, n) => p.screenshot({ path: OUT + n + '.png' });
const ready = (p) => p.waitForSelector('.stage.ready', { timeout: 40000 });
async function signUp(p, name) {
  await p.getByRole('button', { name: /Create your Doppel|New account/ }).click(); await p.getByLabel('Account name').fill(name); await p.getByLabel('Passphrase', { exact: true }).fill(PASS); await p.getByLabel('Passphrase again').fill(PASS);
  await p.getByRole('checkbox').check(); await p.getByRole('button', { name: 'Create account' }).click(); await p.getByText('Shape your counterpart').waitFor();
}
async function connect(p) {
  await p.getByRole('button', { name: 'OpenAI-compatible' }).click(); await p.getByLabel('Address').fill(`http://localhost:${MOCK}/v1`); await p.getByLabel('Model name').fill('test-model');
  await p.getByRole('checkbox', { name: /I agree/ }).check(); await p.getByRole('button', { name: 'Test and save' }).click();
}
async function setUp(p, name, { withModel = true } = {}) {
  await signUp(p, name); await p.getByRole('button', { name: 'Continue' }).click(); await p.getByLabel("Your counterpart's name").fill('Echo'); await p.getByLabel('What should it call you?').fill('Sam');
  await p.getByLabel('About you').fill('I design bridges and I like quiet mornings.'); await p.getByLabel(/One thing to remember/).fill('I have a sister called Mia who lives in Oslo.');
  await p.getByRole('button', { name: 'Continue' }).click(); if (withModel === 'device') { await p.getByRole('button', { name: 'Download and use' }).click(); await p.getByRole('button', { name: 'Connect later' }).click(); } else if (withModel) await connect(p); else await p.getByRole('button', { name: 'Connect later' }).click(); await p.locator('.nameplate').waitFor();
}
const send = async (p, t) => { await p.getByLabel('Message Echo').fill(t); await p.keyboard.press('Enter'); };
const idle = (p) => p.getByRole('button', { name: 'Send' }).waitFor();
const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && ![...document.querySelectorAll('main button, main input, main textarea, header button, header a')].some((e) => { const r = e.getBoundingClientRect(); if (!r.width || e.closest('.side, .log, .swatches')) return false; return r.left < -1 || r.right > innerWidth + 1; }));

const suites = {
  async main() {
    const { p } = await open({ width: 1180, height: 740 }); await ready(p); await p.waitForTimeout(1500); await shot(p, 'landing');
    await p.getByRole('button', { name: 'Create your Doppel' }).click(); await p.getByLabel('Account name').fill('Sam'); await p.getByLabel('Passphrase', { exact: true }).fill(PASS); await p.getByLabel('Passphrase again').fill('different one!'); await p.getByRole('checkbox').check(); await p.getByRole('button', { name: 'Create account' }).click();
    ok('mismatched passphrases are refused', await p.getByText('The two passphrases are different.').isVisible()); await p.getByRole('button', { name: 'Back' }).click();
    await signUp(p, 'Sam'); await p.getByRole('button', { name: 'Starting point 6' }).click();
    await p.getByRole('button', { name: 'Continue' }).click(); await p.getByLabel("Your counterpart's name").fill('Echo'); await p.getByLabel('What should it call you?').fill('Sam'); await p.getByLabel('About you').fill('I design bridges and I like quiet mornings.'); await p.getByLabel(/One thing to remember/).fill('I have a sister called Mia who lives in Oslo.');
    await p.getByRole('button', { name: 'Continue' }).click();
    model.state.mode = '401'; await connect(p); ok('a bad key is explained', await p.getByText('did not accept your API key').waitFor().then(() => true)); model.state.mode = 'ok'; await p.getByRole('button', { name: 'Test and save' }).click(); await p.locator('.nameplate').waitFor(); ok('setup ends in the conversation', true); await p.waitForTimeout(1200); await shot(p, 'talk-empty');
  },
  async talk() {
    const { p } = await open({ width: 1180, height: 740 }); await setUp(p, 'Sam');
    await send(p, 'I am training for a marathon in May, and my sister Mia thinks it is too soon.'); await p.locator('.msg.assistant').waitFor(); await p.waitForTimeout(250); const t1 = await p.locator('.msg.assistant p').innerText(); await idle(p); const t2 = await p.locator('.msg.assistant p').first().innerText(); ok('the reply streams in', t1.length < t2.length && t2.length > 40);
    const req = model.state.seen.at(-1).messages[0].content; ok('identity reaches the model as structured context', /Counterpart's name: Echo/.test(req) && /Call the person: Sam/.test(req) && /design bridges/.test(req)); ok('the relevant memory is retrieved', /sister called Mia/.test(req));
    await p.getByRole('radio', { name: 'Holographic' }).click(); ok('switching mode keeps the conversation', await p.locator('.msg.user').count() === 1); await p.waitForTimeout(4000); await shot(p, 'talk-holo');
    model.state.mode = '500'; await send(p, 'What should I do first?'); await p.getByText('having trouble').waitFor(); ok('a provider failure keeps the message and offers a retry', await p.getByRole('button', { name: 'Try again' }).isVisible()); await shot(p, 'failure'); model.state.mode = 'ok'; await p.getByRole('button', { name: 'Try again' }).click(); await p.waitForFunction(() => document.querySelectorAll('.msg.assistant').length === 2); await idle(p); ok('retry answers', true);
    model.state.delay = 150; await send(p, 'Tell me more.'); await p.waitForTimeout(700); await p.getByRole('button', { name: 'Stop' }).click(); await p.getByText('(stopped)').waitFor(); ok('a reply can be stopped and is kept', true); model.state.delay = 25;
  },
  async library() {
    const { p } = await open({ width: 900, height: 560 }); await setUp(p, 'Sam'); await p.getByRole('radio', { name: 'Holographic' }).click(); await send(p, 'I am training for a marathon in May, and my sister Mia thinks it is too soon.'); await p.locator('.msg.assistant').waitFor(); await idle(p);
    await p.getByRole('button', { name: 'Suggest memories' }).click(); await p.getByText('waiting for you in Library').waitFor(); await p.getByRole('link', { name: 'Library' }).click(); await p.locator('.side').getByRole('link', { name: /Memory/ }).click(); await p.getByRole('heading', { name: 'Waiting for you' }).waitFor(); await shot(p, 'memory');
    ok('a suggestion with a real quote waits for approval', await p.getByText('You are training for a marathon in May.').isVisible()); ok('a suggestion with an invented quote is rejected', await p.getByText('yacht').count() === 0);
    await p.getByRole('button', { name: 'Keep' }).click(); await p.getByRole('heading', { name: 'Waiting for you' }).waitFor({ state: 'detached' });
    await p.getByRole('link', { name: 'Simulate' }).click(); await p.getByLabel('The situation').fill('I have a job offer in Oslo, near my sister Mia. Should I take it?'); await shot(p, 'simulate'); await p.getByRole('button', { name: 'Run simulation' }).click(); await p.getByText('What I assumed').waitFor(); await shot(p, 'simulation'); ok('a simulation separates known facts from assumptions', await p.locator('.known li').count() === 1 && await p.locator('.assumed li').count() === 2);
    await p.getByRole('button', { name: 'Talk it through' }).click(); await p.locator('.nameplate').waitFor(); await send(p, 'What would I miss?'); await p.locator('.msg.assistant').waitFor(); await idle(p); ok('talking it through carries the simulation', /<simulation>/.test(model.state.seen.at(-1).messages[0].content));
    await p.reload(); await p.getByRole('button', { name: 'Continue as Sam' }).click(); await p.getByLabel('Passphrase').fill('wrong passphrase'); await p.getByRole('button', { name: 'Unlock' }).click(); await p.getByText('does not open this account').waitFor(); ok('a wrong passphrase is refused', true);
    await p.getByLabel('Passphrase').fill(PASS); await p.getByRole('button', { name: 'Unlock' }).click(); await p.locator('.nameplate').waitFor(); ok('returning restores mode, identity and conversation', await p.getByRole('radio', { name: 'Holographic' }).getAttribute('aria-checked') === 'true' && await p.locator('.nameplate strong').innerText() === 'Echo' && await p.locator('.msg').count() > 1);
    const raw = await p.evaluate(async () => { const d = await new Promise((r) => { const q = indexedDB.open('doppel'); q.onsuccess = () => r(q.result); }); const rows = await new Promise((r) => { const q = d.transaction('records').objectStore('records').getAll(); q.onsuccess = () => r(q.result); }); return { n: rows.length, text: rows.map((x) => x.key + new TextDecoder().decode(x.data)).join('') }; }); ok('stored records are encrypted', raw.n > 5 && !/marathon|Mia|bridges|Echo/.test(raw.text));
    await p.setViewportSize({ width: 1180, height: 740 });
    for (const [h, n] of [['conversations', 'conversations'], ['identity', 'identity'], ['voice', 'voice'], ['model', 'model'], ['privacy', 'privacy'], ['activity', 'activity'], ['appearance', 'appearance']]) { await p.goto(URL0 + '#/library/' + h); await p.waitForTimeout(h === 'appearance' ? 1800 : 150); await shot(p, 'lib-' + n); }
    await p.goto(URL0 + '#/library/memory'); await p.getByText('sister called Mia').waitFor(); await p.locator('.row', { hasText: 'Mia' }).getByRole('button', { name: 'Delete' }).click(); await p.locator('.confirm .solid').click(); ok('a deleted memory is gone', await p.getByText('sister called Mia').count() === 0);
    await p.goto(URL0 + '#/'); await send(p, 'Where does my sister Mia live?'); await p.waitForTimeout(400); await idle(p); const s = model.state.seen.at(-1).messages[0].content; ok('a deleted memory never reaches the model again', !/lives in Oslo/.test(s));
  },
  async accounts() {
    const { p, ctx } = await open({ width: 900, height: 600 }); await setUp(p, 'First'); await send(p, 'My secret word is heliotrope.'); await p.locator('.msg.assistant').waitFor(); await idle(p);
    const p2 = await ctx.newPage(); await p2.goto(URL0); await p2.getByRole('button', { name: 'Continue as First' }).click(); await p2.getByLabel('Passphrase').fill(PASS); await p2.getByRole('button', { name: 'Unlock' }).click(); ok('a second tab cannot open the same account', await p2.getByText('already open in another tab').waitFor().then(() => true)); await p2.close();
    await p.goto(URL0 + '#/library/privacy'); const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download encrypted backup' }).click()]); const file = OUT + 'backup.json'; await dl.saveAs(file); ok('the backup is encrypted', !/heliotrope/.test(await readFile(file, 'utf8')));
    const [d2] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download readable copy' }).click()]); await d2.saveAs(OUT + 'readable.json'); const read = await readFile(OUT + 'readable.json', 'utf8'); ok('the readable copy has the data but no key field', /heliotrope/.test(read) && !/"key"/.test(read));
    await p.getByRole('button', { name: 'Lock' }).click(); await setUp(p, 'Second', { withModel: false }); ok('without a model the app says so', await p.getByText('Echo has no mind yet').isVisible()); await p.goto(URL0 + '#/library/conversations'); ok('a second account sees none of the first', await p.getByText('heliotrope').count() === 0 && await p.getByText('Your conversations will be kept here.').isVisible());
    await p.getByRole('button', { name: 'Lock' }).click(); await p.getByRole('button', { name: 'Continue as First' }).click(); await p.getByLabel('Passphrase').fill(PASS); await p.getByRole('button', { name: 'Unlock' }).click(); await p.locator('.nameplate').waitFor(); await p.goto(URL0 + '#/library/privacy');
    await p.getByLabel('Current passphrase').fill(PASS); await p.getByLabel('New passphrase').fill('a brand new phrase'); await p.getByRole('button', { name: 'Change passphrase' }).click(); await p.getByText('Passphrase changed.').waitFor(); await p.getByLabel('Passphrase, to confirm').fill('a brand new phrase'); await p.getByRole('button', { name: 'Delete my account' }).click(); await p.getByRole('button', { name: 'Restore a backup' }).waitFor();
    ok('account deletion removes it', await p.getByRole('button', { name: 'Continue as First' }).count() === 0); await p.getByRole('button', { name: 'Restore a backup' }).click(); await p.getByLabel('Backup file').setInputFiles(file); await p.getByLabel('Passphrase').fill(PASS); await p.getByRole('button', { name: 'Restore', exact: true }).click(); await p.locator('.nameplate').waitFor(); ok('a backup restores the conversation', await p.locator('.msg.user', { hasText: 'heliotrope' }).count() === 1);
  },
  async voice() {
    // The test browser has no microphone or voices, so both browser speech interfaces are replaced here.
    const { p, ctx } = await open({ width: 900, height: 600 }); await p.addInitScript(() => {
      class R { start() { window.rec = this; window.live = (window.live ?? 0) + 1; } abort() { if (window.rec === this) { window.rec = null; window.live--; } } stop() { this.abort(); } } window.SpeechRecognition = window.webkitSpeechRecognition = R;
      window.hear = (t, fin = true) => window.rec.onresult({ results: [Object.assign([{ transcript: t }], { isFinal: fin })] }); window.spoken = []; let cur = null, timer;
      Object.defineProperty(window, 'speechSynthesis', { value: { speaking: false, getVoices: () => [], addEventListener() {}, removeEventListener() {}, speak(u) { cur = u; this.speaking = true; window.spoken.push(u.text); setTimeout(() => { u.onstart?.({}); u.onboundary?.({ name: 'word', charIndex: 0 }); }, 10); timer = setTimeout(() => { this.speaking = false; u.onend?.({}); }, window.slow ? 4000 : 250); }, cancel() { clearTimeout(timer); this.speaking = false; const u = cur; cur = null; setTimeout(() => u?.onerror?.({ error: 'canceled' }), 0); } } });
      window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    }); await p.reload(); await setUp(p, 'Voice');
    await p.getByRole('button', { name: 'Start voice conversation' }).click(); await p.getByText('Before you use the microphone').waitFor(); await shot(p, 'voice-consent'); ok('the microphone stays off until the person agrees', await p.evaluate(() => !window.rec)); await p.getByRole('button', { name: 'Agree and start' }).click(); await p.getByText('Microphone on').waitFor(); ok('listening is shown clearly', true);
    await shot(p, 'voice-listening'); await p.evaluate(() => { window.hear('I am thinking about', false); }); await p.evaluate(() => window.hear('I am thinking about moving to Oslo')); await p.locator('.msg.user', { hasText: 'moving to Oslo' }).waitFor(); ok('speech becomes a message after a pause', true);
    await p.locator('.live.speaking').waitFor(); ok('the microphone is off while it speaks', await p.evaluate(() => !window.rec)); await p.getByText('Microphone on').waitFor(); ok('the reply is spoken in sentences, then it listens again', (await p.evaluate(() => window.spoken.length)) >= 3);
    await p.evaluate(() => { window.slow = true; window.hear('Tell me about bridges'); }); await p.locator('.live.speaking').waitFor(); await p.getByRole('button', { name: 'Interrupt' }).click(); await p.getByText('Microphone on').waitFor(); ok('interrupting returns the turn at once', await p.evaluate(() => !speechSynthesis.speaking && !!window.rec)); await p.evaluate(() => window.hear('Actually never mind')); await p.locator('.msg.user', { hasText: 'never mind' }).waitFor(); ok('the next turn after an interruption is not lost', true);
    await p.getByRole('button', { name: 'End voice' }).click(); await p.getByLabel('Message Echo').waitFor(); ok('ending voice releases the microphone', await p.evaluate(() => !window.rec)); await p.getByRole('button', { name: 'Start voice conversation' }).click(); await p.waitForFunction(() => window.rec); await p.evaluate(() => window.rec.onerror({ error: 'not-allowed' })); ok('a blocked microphone is explained', await p.getByText('microphone is blocked').waitFor().then(() => true)); await ctx.close();
  },
  async phone() {
    const { p } = await open({ width: 390, height: 844 }, { hasTouch: true, isMobile: true, deviceScaleFactor: 1 }); await ready(p); await p.waitForTimeout(900); await shot(p, 'm-landing'); ok('phone: landing fits', await fits(p)); await p.getByRole('button', { name: 'Create your Doppel' }).click(); await p.waitForTimeout(900); await shot(p, 'm-create'); await p.getByRole('button', { name: 'Back' }).click();
    await signUp(p, 'Phone'); await p.waitForTimeout(900); await shot(p, 'm-setup'); ok('phone: setup fits', await fits(p)); await p.getByRole('button', { name: 'Continue' }).click(); await p.getByLabel("Your counterpart's name").fill('Echo'); await p.getByRole('button', { name: 'Continue' }).click(); await connect(p); await p.locator('.nameplate').waitFor();
    await send(p, 'Good evening.'); await p.locator('.msg.assistant').waitFor(); await idle(p); await p.waitForTimeout(600); await shot(p, 'm-talk'); ok('phone: conversation fits', await fits(p)); for (const h of ['simulate', 'library/memory', 'library/privacy', 'library/appearance']) { await p.goto(URL0 + '#/' + h); await p.waitForTimeout(700); await shot(p, 'm-' + h.replace('/', '-')); ok('phone: ' + h + ' fits', await fits(p)); }
    await p.setViewportSize({ width: 820, height: 1180 }); await p.goto(URL0 + '#/'); await p.waitForTimeout(900); await shot(p, 't-talk'); ok('tablet: conversation fits', await fits(p));
  },
  // Opt-in: uses the real free model. MODEL_DIR holds the files of Qwen3.5-2B-q4f32_1-MLC, so nothing is downloaded.
  async device() {
    const dir = await mkdtemp(tmpdir() + '/doppel-'), ctx = await chromium.launchPersistentContext(dir, { executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', viewport: { width: 900, height: 600 }, args: ['--no-sandbox', '--enable-unsafe-webgpu', '--disable-dev-shm-usage', ...(process.env.GPU ? [] : ['--use-webgpu-adapter=swiftshader'])] }), p = await ctx.newPage(), asked = []; p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => problems.push(e.message));
    // The processor plays the graphics chip here, so the 3D figure is switched off to leave it for the model.
    await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; }); await p.goto(URL0);
    await ctx.route('https://huggingface.co/**', async (r) => { const f = r.request().url().split('/').pop().split('?')[0]; asked.push(f); if (asked.length === 6) return r.abort(); await r.fulfill({ status: 302, headers: { location: `http://localhost:${PORT}/model/${f}`, 'access-control-allow-origin': '*' } }); });
    const T = 900000, t0 = Date.now(), at = () => Math.round((Date.now() - t0) / 1000) + ' s';
    await setUp(p, 'Sam', { withModel: 'device' }); await p.getByText('Getting ready').waitFor(); await shot(p, 'device-loading');
    await p.goto(URL0 + '#/library/model'); await p.getByRole('button', { name: 'Download and use' }).waitFor({ timeout: 60000 }); ok('an interrupted download can be restarted', true);
    await p.getByRole('button', { name: 'Download and use' }).click(); await p.getByText('Ready. It runs').waitFor({ timeout: 240000 }); ok('the free model downloads and starts', true); console.log('  ready after ' + at()); await shot(p, 'device-ready');
    if (!process.env.GPU) console.log('SKIP the reply itself needs a graphics chip; set GPU=1 where there is one'); else {
      await p.goto(URL0 + '#/'); await send(p, 'What is my sister called, and where does she live?'); await p.locator('.msg.assistant').waitFor(); await p.waitForFunction(() => document.querySelector('.msg.assistant p')?.innerText.length > 5 && document.querySelector('[aria-label="Send"]'), null, { timeout: T });
    const a = await p.locator('.msg.assistant p').first().innerText(); console.log('  ' + at() + ' reply: ' + a); ok('it answers from a stored memory', /Mia/.test(a) && /Oslo/.test(a)); ok('no reasoning text leaks', !/think>/.test(a)); await shot(p, 'device-talk'); }
    await ctx.close(); await rm(dir, { recursive: true, force: true });
  },
  async noGraphics() {
    const { p } = await open({ width: 1100, height: 760 }); await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; }); problems.length = 0; await p.reload(); await p.getByText('cannot show 3D graphics').waitFor(); await setUp(p, 'Flat'); await send(p, 'Hello'); await p.locator('.msg.assistant').waitFor(); ok('without 3D the conversation still works', true); for (let i = problems.length; i--;) if (/WebGL/i.test(problems[i])) problems.splice(i, 1);
  },
};
for (const [n, f] of Object.entries(suites)) if (only ? only === n : n !== 'device') { try { await f(); } catch (e) { failed++; console.log(`FAIL ${n} stopped: ${e.message.split('\n').slice(0, 4).join(' | ')}`); for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: OUT + 'stopped-' + n + '.png' }).catch(() => {}); } }
ok('no page errors', !problems.length); for (const x of new Set(problems)) console.log('  ' + x); await browser.close(); web.close(); model.close(); process.exit(failed ? 1 : 0);
