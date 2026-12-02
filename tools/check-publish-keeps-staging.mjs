/* Publishing keeps Staging (Perry, 2 Dec 2026). The glossary group publishes the draft while it works on the next
   version in Staging, so publishing must not ask for Staging to be emptied, and must not lose it.
   Serves this repository at /glossary/ with a stand-in sign-in and a stand-in save relay that keeps every commit in
   memory (nothing is sent anywhere). The online draft is this repository's .console/draft.json, plus made-up staged
   changes (TEST-…) so the check never depends on what is staged today. Then, in headless Chromium:
   1. Draft & Publish shows a note that Staging is kept, not an instruction to apply or discard it;
   2. Publish opens the release form (it isn't refused) and says what Staging keeps;
   3. the published glossary.json holds the draft's changes and none of the staged ones;
   4. the online draft written with the publish keeps every staged term and classification change;
   5. this browser still has them, and a second browser loading the new online draft has them too;
   6. no page errors.
   Run: node tools/check-publish-keeps-staging.mjs   (needs playwright: NODE_PATH=<global node_modules> if it isn't
   installed here; BACK_JS=<path> for a local copy of /assets/back.js; CONSOLE=<path> to check another console file) */
import { createServer } from 'http';
import { readFileSync, existsSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const back = process.env.BACK_JS ? readFileSync(process.env.BACK_JS, 'utf8') : await (await fetch('https://resources.mismo.org/assets/back.js')).text();
const consoleHtml = readFileSync(process.env.CONSOLE || join(ROOT, 'console', 'index.html'), 'utf8');
const session = `window.ResourcesSession = new Proxy({}, { get: (t, k) => k === 'current' ? () => ({ email: 'test.person@mismo.org', name: 'Test Person' })
  : k === 'token' ? () => 'test' : k === 'requireAccess' ? () => Promise.resolve() : k === 'role' ? () => 'admin' : k === 'canEdit' ? () => true : () => undefined });`;

/* ---- the online copy: the repository's files, with made-up staged changes added to the draft ---- */
const read = rel => readFileSync(join(ROOT, rel), 'utf8');
const glossary = JSON.parse(read('data/glossary.json'));
const draft = JSON.parse(read('.console/draft.json'));
draft.staged = draft.staged || {}; draft.vocabPending = draft.vocabPending || []; draft.diff = draft.diff || { added: [], edited: [], removed: [] };
if (!(draft.diff.added.length + draft.diff.edited.length + draft.diff.removed.length)) {   // the draft needs something to publish
  const t = glossary.terms.find(x => x.id && x.term);
  draft.diff.edited.push({ ID: t.id, Term: t.term, Definition: t.definition + ' (test edit)', Source: t.source, TermType: t.termType, FocusArea: t.focusArea, AKA: '', Related: '' });
}
draft.staged['TEST-ADD-1'] = { action: 'add', origin: 'manual', data: { Term: 'Zzz Staged Test Term', Definition: 'A made-up staged addition for this check.', TermType: 'Data', FocusArea: '', Source: '', AKA: '', Related: '' } };
draft.vocabPending.push({ op: 'add', field: 'FocusArea', from: null, to: '#TestStagedArea', by: 'Test Person', at: new Date().toISOString() });
draft.savedAt = new Date(Date.now() - 60000).toISOString();
const STAGED = Object.keys(draft.staged).sort(), VOCAB = draft.vocabPending.length;
const draftAdds = draft.diff.added.map(r => r.Term).filter(Boolean), draftRemoved = new Set(draft.diff.removed);
const FILES = { 'data/glossary.json': read('data/glossary.json'), 'data/reference.json': read('data/reference.json'), '.console/draft.json': JSON.stringify(draft) };
let commits = [], N = 1;

const types = { js: 'text/javascript', json: 'application/json', html: 'text/html', css: 'text/css' };
const srv = createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/assets/back.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(back); }
  if (u === '/assets/session.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(session); }
  if (u === '/glossary/console/' || u === '/glossary/console/index.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(consoleHtml); }
  let f = u.startsWith('/glossary/') ? join(ROOT, u.slice(10)) : null;
  if (f && existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!f || !existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[f.split('.').pop()] || 'application/octet-stream' }); res.end(readFileSync(f));
}).listen(0);
const base = 'http://localhost:' + srv.address().port;

/* ---- the stand-in save relay (and GitHub reads), as build-console-preview.py does it ---- */
const json = (r, st, o) => r.fulfill({ status: st, contentType: 'application/json', body: JSON.stringify(o) });
async function relay(route) {
  const req = route.request(), url = req.url(), m = req.method();
  if (/api\.github\.com\/repos\//.test(url)) {
    const c = url.match(/\/contents\/([^?]+)/), t = c && FILES[decodeURIComponent(c[1])];
    return t == null ? json(route, c ? 404 : 200, c ? {} : []) : route.fulfill({ status: 200, body: t });
  }
  if (/fonts\.g/.test(url)) return route.fulfill({ status: 404, body: '' });
  const p = url.replace(/^https:\/\/[^/]+/, '').split('?')[0];
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  if (p.startsWith('/glossary-data/')) return json(route, 200, { data: { docs: {} }, sha: 's1' });
  let mm = p.match(/^\/glossary\/data\/([a-z0-9-]+)$/);
  if (mm && m === 'GET') { const t = FILES['data/' + mm[1] + '.json']; return json(route, 200, t ? { data: JSON.parse(t), sha: 'v' + N } : { data: null, sha: null }); }
  mm = p.match(/^\/glossary\/file\/(.+)$/);
  if (mm && m === 'GET') { const rel = decodeURIComponent(mm[1]), t = FILES[rel]; return t == null ? json(route, 404, { error: 'NOT_FOUND' }) : json(route, 200, { path: rel, sha: 'v' + N, content: Buffer.from(t).toString('base64') }); }
  if (p === '/glossary/commit' && m === 'POST') {
    commits.push(body); N++; for (const f of body.files || []) FILES[f.path] = f.content;
    return json(route, 200, { commit: 'c0ffee' + String(N).padStart(34, '0'), sha: 'v' + N });
  }
  if (m !== 'GET') { N++; return json(route, 200, { sha: 'v' + N, commit: 'c' + N, savedBy: 'Test Person' }); }   // other saves stay here
  return json(route, 404, { error: 'NOT_FOUND' });
}

const b = await chromium.launch(); const errors = []; const fails = []; const passes = [];
const ok = (c, m, d) => { (c ? passes : fails).push(m + (c || d === undefined ? '' : '  ' + JSON.stringify(d).slice(0, 300))); };
const pause = ms => new Promise(r => setTimeout(r, ms));
async function open() {
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, acceptDownloads: true });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => { if (!/ResourcesSession|is not a function|Cannot read properties of undefined/.test(e.message)) errors.push(e.message); });
  pg.on('console', m => { if (/Content Security Policy|Refused to/.test(m.text())) errors.push('safety list refused: ' + m.text().slice(0, 160)); });
  pg.on('dialog', d => d.dismiss());
  await pg.route(/lambda-url|api\.github\.com|fonts\.g/, relay);
  await pg.goto(base + '/glossary/console/'); await pg.waitForSelector('nav button[data-hq="terms"][aria-current]', { timeout: 60000 });
  await pg.waitForFunction(() => typeof staged !== 'undefined' && Object.keys(staged).length > 0, null, { timeout: 30000 }).catch(() => {});
  await pause(1500); return pg;
}
const state = pg => pg.evaluate(() => ({ staged: Object.keys(staged).sort(), vocab: vocabPending.length, draft: draftD().total }));

const pg = await open();
let s = await state(pg);
ok(JSON.stringify(s.staged) === JSON.stringify(STAGED) && s.vocab === VOCAB && s.draft > 0, `the console loads the online draft: ${s.draft} draft changes, ${STAGED.length} staged term changes, ${VOCAB} staged classification changes`, { staged: s.staged.length, vocab: s.vocab, draft: s.draft });

/* 1 */
await pg.click('nav button[data-hq="publish"]'); await pause(600);
const banner = await pg.evaluate(() => { const b = document.querySelector('.banner.info, .banner.warn'); return b ? { cls: b.className, text: b.textContent } : null; });
ok(banner && /\binfo\b/.test(banner.cls) && /in Staging\. They aren’t part of this version: publishing leaves them in Staging for the next one\./.test(banner.text) && !/Apply or discard/.test(banner.text),
   'Draft & Publish: a note that Staging is kept for the next version, not a warning to apply or discard it', banner);

/* 2 */
await pg.click('#pubBtn'); await pause(500);
const dlg = await pg.evaluate(() => { const d = document.querySelector('#layer .dlg'); return d ? { title: d.querySelector('h3').textContent, text: d.querySelector('.db').textContent } : null; });
const keeps = new RegExp(`Staging keeps its ${STAGED.length.toLocaleString('en-US')} term changes? and ${VOCAB} classification changes?\\. They aren’t published with this version\\.`);
ok(dlg && dlg.title === 'Publish a new version' && keeps.test(dlg.text), 'Publish opens the release form (not refused), and says what Staging keeps', dlg && { title: dlg.title, text: dlg.text.slice(0, 260) });
if (dlg && dlg.title === 'Publish a new version') {
  await pg.fill('#rfLabel', '2099.01');
  await pg.check('[name="pubStage"][value="final"]');
  await pg.check('#rfOk');
  await pg.click('#layer [data-ok]');
  await pg.waitForFunction(() => /published/.test((document.querySelector('#layer .dlg h3') || {}).textContent || ''), null, { timeout: 30000 }).catch(() => {});
  await pause(800);
}
const result = await pg.evaluate(() => (document.querySelector('#layer .dlg h3') || {}).textContent || '');
ok(/^2099\.01 published as Final$/.test(result), 'the version publishes', result);

/* 3 */
const c = commits[commits.length - 1] || { files: [] };
const file = p => { const f = c.files.find(x => x.path === p); return f ? JSON.parse(f.content) : null; };
const pub = file('data/glossary.json'), after = file('.console/draft.json');
const names = new Set((pub?.terms || []).map(t => t.term)), ids = new Set((pub?.terms || []).map(t => t.id));
ok(!!pub && draftAdds.every(t => names.has(t)) && [...draftRemoved].every(id => !ids.has(id)), `the published glossary has the draft's changes (${draftAdds.length} additions, ${draftRemoved.size} removals)`, pub ? { missing: draftAdds.filter(t => !names.has(t)).slice(0, 5) } : 'no glossary.json in the commit');
const stagedOnly = Object.values(draft.staged).filter(x => x.action === 'add').map(x => x.data.Term).filter(t => t && !draftAdds.includes(t) && !glossary.terms.some(g => g.term === t));
ok(!!pub && stagedOnly.every(t => !names.has(t)), `...and none of the staged additions (${stagedOnly.length} checked)`, stagedOnly.filter(t => names.has(t)).slice(0, 5));

/* 4 */
ok(!!after && JSON.stringify(Object.keys(after.staged || {}).sort()) === JSON.stringify(STAGED) && (after.vocabPending || []).length === VOCAB && after.summary?.staged === STAGED.length,
   'the online draft written with the publish keeps every staged term and classification change', after && { staged: Object.keys(after.staged || {}).length, vocab: (after.vocabPending || []).length, summary: after.summary });
ok(!!after && !(after.diff.added.length + after.diff.edited.length + after.diff.removed.length), '...and its draft is empty, as before', after && after.summary);

/* 5 */
s = await state(pg);
ok(JSON.stringify(s.staged) === JSON.stringify(STAGED) && s.vocab === VOCAB && s.draft === 0, 'this browser keeps Staging, and its draft is empty', { staged: s.staged.length, vocab: s.vocab, draft: s.draft });
await pg.click('#layer [data-ok]').catch(() => {}); await pause(300);
await pg.click('nav button[data-hq="staging"]'); await pause(700);
const tile = await pg.evaluate(() => [...document.querySelectorAll('.stiles .tile')].map(t => t.innerText.replace(/\s+/g, ' ').toLowerCase()).find(t => /total staged/.test(t)) || '');
ok(new RegExp(`^${(STAGED.length + VOCAB).toLocaleString('en-US')} total staged`).test(tile), 'Staging still lists them (its Total Staged counts term and classification changes)', tile);
const pg2 = await open(); s = await state(pg2);
ok(JSON.stringify(s.staged) === JSON.stringify(STAGED) && s.vocab === VOCAB && s.draft === 0, 'a second browser, loading the online draft after the publish, has the same Staging', { staged: s.staged.length, vocab: s.vocab, draft: s.draft });

/* 6 */
ok(!errors.length, 'no page errors', errors);
await b.close(); srv.close();
passes.forEach(m => console.log('PASS ' + m)); fails.forEach(m => console.log('FAIL ' + m));
if (fails.length) { console.log(`${fails.length} FAILED`); process.exit(1); }
console.log(`Publish check passed: Staging (${STAGED.length} term changes, ${VOCAB} classification changes) is kept through a publish.`);
