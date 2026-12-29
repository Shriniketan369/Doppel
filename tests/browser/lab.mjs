// Development aid: renders the character alone. Usage: node lab.mjs <name> <w> <h> "<js>" ...
import { chromium } from 'playwright-core';
const [w, h, ...steps] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
const seen = new Set(); p.on('console', (m) => { const t = m.text().slice(0, 900); if (m.type() !== 'debug' && !seen.has(t)) { seen.add(t); console.log(t); } }); p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:5199/avatar-lab.html'); await p.waitForFunction('window.ready', null, { timeout: 60000 });
for (const s of steps) { const i = s.indexOf(':'); await p.evaluate(s.slice(i + 1)); await p.waitForTimeout(700); await p.screenshot({ path: `tests/browser/out/${s.slice(0, i)}.png` }); }
await b.close();
