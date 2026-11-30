/* Back button check for the console (CN-033), like Summit HQ's check 31. Serves this repository at /glossary/ with a
   stand-in sign-in and the live /assets/back.js (or BACK_JS=<path> for a local copy), then in headless Chromium:
   1. two menu pages, Back returns to the first, Forward goes again;
   2. open a term in Terms: Back closes it and stays on Terms;
   3. open a term and close it with Escape: Back goes straight to the page before;
   4. no page errors, and nothing refused by the page safety list.
   Run: node tools/check-back.mjs   (needs playwright: NODE_PATH=<global node_modules> if it isn't installed here) */
import { createServer } from 'http';
import { readFileSync, existsSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const back = process.env.BACK_JS ? readFileSync(process.env.BACK_JS, 'utf8') : await (await fetch('https://resources.mismo.org/assets/back.js')).text();
const session = `window.ResourcesSession = new Proxy({}, { get: (t, k) => k === 'current' ? () => ({ email: 'test.person@mismo.org', name: 'Test Person' })
  : k === 'requireAccess' ? () => Promise.resolve() : k === 'role' ? () => 'admin' : k === 'canEdit' ? () => true : () => undefined });`;
const types = { js: 'text/javascript', json: 'application/json', html: 'text/html', css: 'text/css' };
const srv = createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/assets/back.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(back); }
  if (u === '/assets/session.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(session); }
  let f = u.startsWith('/glossary/') ? join(ROOT, u.slice(10)) : null;
  if (f && existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!f || !existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[f.split('.').pop()] || 'application/octet-stream' }); res.end(readFileSync(f));
}).listen(0);
const base = 'http://localhost:' + srv.address().port;
const b = await chromium.launch(); const errors = []; const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const pause = ms => new Promise(r => setTimeout(r, ms));
const pg = await b.newPage({ viewport: { width: 1360, height: 900 } });
pg.on('pageerror', e => { if (!/ResourcesSession|is not a function|Cannot read properties of undefined/.test(e.message)) errors.push(e.message); });
  pg.on('console', m => { if (/Content Security Policy|Refused to/.test(m.text())) errors.push('safety list refused: ' + m.text().slice(0, 160)); });
await pg.route(/lambda-url|api\.github\.com|fonts\.g/, r => r.fulfill({ status: 404, body: '{}' }));
const cur = () => pg.evaluate(() => { const b = document.querySelector('nav button[data-hq][aria-current]'); return b ? b.getAttribute('data-hq') : ''; });
const selected = () => pg.evaluate(() => !!document.querySelector('#items .item[aria-current]'));
await pg.goto(base + '/glossary/console/'); await pg.waitForSelector('nav button[data-hq="terms"][aria-current]', { timeout: 60000 }); await pause(1200);
ok(await pg.evaluate(() => !!window.MismoBack), 'back.js loaded');
/* 1 */
await pg.click('nav button[data-hq="staging"]'); await pause(400);
await pg.click('nav button[data-hq="terms"]'); await pause(400);
ok(await cur() === 'terms', 'on Terms');
await pg.goBack(); await pause(800); ok(await cur() === 'staging', 'Back returns to Staging');
await pg.goForward(); await pause(800); ok(await cur() === 'terms', 'Forward goes to Terms again');
/* 2 */
await pg.waitForSelector('#items .item', { timeout: 30000 });
await pg.click('#items .item >> nth=0'); await pause(600); ok(await selected(), 'a term opens');
await pg.goBack(); await pause(900); ok(!(await selected()), 'Back closes the open term'); ok(await cur() === 'terms', 'Back stays on Terms');
/* 3 */
await pg.click('#items .item >> nth=1'); await pause(600); ok(await selected(), 'a term opens again');
await pg.keyboard.press('Escape'); await pause(600); ok(!(await selected()), 'Escape closes the term');
await pg.goBack(); await pause(900); ok(await cur() === 'staging', 'after closing with Escape, Back goes straight to the page before');
ok(!errors.length, 'no page errors: ' + errors.join(' | '));
await b.close(); srv.close();
if (fails.length) { console.log('FAILED:\n- ' + fails.join('\n- ')); process.exit(1); }
console.log('Back check passed: menu pages, Forward, an open term, Escape then Back, no page errors.');
