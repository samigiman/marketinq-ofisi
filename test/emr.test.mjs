// Söhbətdə verilən göstərişlər: iş ver, ötür, soruş, iclas, çıxar/işə götür (təsdiqə). Demo rejim: sadə qaydalar, model çağırılmır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function startServer(dir, extra = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, MOCK: '1', PORT: '0', OUT_DIR: dir, MEMORY_DIR: path.join(dir, 'yaddas'), PC_DIR: path.join(dir, 'pc'), MOCK_DELAY: '0', MEMORY_RUFLO: '0', SOCIAL: '0', INITIATIVE: '0', TALKS: '0', STUDY: '0', UPDATE_CHECK: '0', ...extra } });
    let out = ''; const t = setTimeout(() => { p.kill(); reject(new Error('server başlamadı: ' + out)); }, 15000);
    p.stdout.on('data', d => { out += d; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); resolve({ base: `http://127.0.0.1:${m[1]}`, stop: () => new Promise(r => { if (p.exitCode !== null || p.signalCode) return r(); p.once('close', r); p.kill('SIGKILL'); }) }); } });
    p.stderr.on('data', d => (out += d)); p.on('error', reject);
  });
}
const post = (base, u, data) => fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
const chat = async (base, agentId, message, extra = {}) => { const r = await post(base, '/api/chat', { agentId, message, ...extra }); const h = r.headers.get('x-order'); return { status: r.status, text: await r.text(), order: h ? JSON.parse(decodeURIComponent(h)) : null }; };
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('vaxt bitdi'); await new Promise(r => setTimeout(r, 50)); } };
function events(base) {
  const got = []; const ac = new AbortController();
  fetch(base + '/api/events', { signal: ac.signal }).then(async r => { const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const c = buf.slice(0, i); buf = buf.slice(i + 2); const m = c.match(/^data: (.*)$/m); if (m) got.push(JSON.parse(m[1])); } } }).catch(() => {});
  return { got, close: () => ac.abort() };
}

test('direktor: tapşırığı həmkara ötürür, yanına gedib danışır, iş başlayır və bitəndə hər ikisi xatırlayır', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-emr-')); const s = await startServer(dir); const ev = events(s.base);
  try {
    await new Promise(r => setTimeout(r, 200));
    const c = await chat(s.base, 'cmo', 'Tural-a tapşır, yay endirimi üçün instagram posteri hazırlasın', { reqId: 'r1' });
    assert.equal(c.status, 200); assert.equal(c.order.action, 'delegate'); assert.equal(c.order.status, 'started'); assert.equal(c.order.target, 'designer'); assert.ok(c.order.jobId);
    assert.ok(!/Tapşırıq bölməsi/.test(c.text));
    const o = await until(() => ev.got.find(e => e.type === 'order' && e.reqId === 'r1'));
    assert.equal(o.agentId, 'cmo'); assert.equal(o.target, 'designer');
    const talk = await until(() => ev.got.find(e => e.type === 'talk' && e.order && e.a === 'cmo' && e.b === 'designer'));
    assert.ok(talk.lines.length >= 2 && talk.lines[0].who === 'cmo');
    const done = await until(() => ev.got.find(e => e.type === 'job' && e.phase === 'done' && e.jobId === c.order.jobId), 20000);
    assert.equal(done.agentId, 'designer'); assert.equal(done.by, 'cmo');
    await until(async () => /ötürdü/.test(await readFile(path.join(dir, 'yaddas', 'designer.jsonl'), 'utf8').catch(() => '')));
    await until(async () => /işi hazırdır/.test(await readFile(path.join(dir, 'yaddas', 'cmo.jsonl'), 'utf8').catch(() => '')));
  } finally { ev.close(); await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('işdən çıxarma və işə götürmə icra olunmur, təsdiqə gedir; direktoru və olmayan vəzifəni hədəfləmək olmaz', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-emr-')); const s = await startServer(dir);
  try {
    const f = await chat(s.base, 'cmo', 'Muradı işdən çıxart, bezdim');
    assert.equal(f.order.action, 'fire'); assert.equal(f.order.status, 'confirm'); assert.equal(f.order.target, 'copy');
    assert.ok((await (await fetch(s.base + '/api/staff')).json()).hired.includes('copy'), 'hələ işdədir');
    assert.equal((await chat(s.base, 'cmo', 'Elvini işdən çıxart')).order, null, 'özünü/direktoru çıxarmaq: göstəriş yoxdur');
    const h = await chat(s.base, 'cmo', 'Nicatı işə götür');
    assert.equal(h.order.action, 'hire'); assert.equal(h.order.status, 'confirm'); assert.equal(h.order.target, 'seo');
    assert.ok(!(await (await fetch(s.base + '/api/staff')).json()).hired.includes('seo'));
    assert.equal((await chat(s.base, 'cmo', 'Turalı işə götür')).order.status, 'invalid', 'artıq işdədir');
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('iclas, öz işi, soruşmaq; adi işçi başqasına iş verə bilmir; adi söhbət göstəriş deyil', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-emr-')); const s = await startServer(dir); const ev = events(s.base);
  try {
    await new Promise(r => setTimeout(r, 200));
    assert.equal((await chat(s.base, 'cmo', 'hamını topla iclas otağına')).order.action, 'meeting');
    assert.equal((await chat(s.base, 'designer', 'iclas topla')).order.status, 'not-lead');
    const t = await chat(s.base, 'designer', 'yay endirimi üçün banner hazırla');
    assert.equal(t.order.action, 'task'); assert.equal(t.order.status, 'started'); assert.ok(t.order.jobId);
    assert.equal((await chat(s.base, 'designer', 'Leylaya tapşır ki logo hazırlasın')).order.status, 'not-lead');
    const a = await chat(s.base, 'cmo', 'Leyladan soruş, yeni kampaniya üçün hansı rəngləri təklif edir');
    assert.equal(a.order.action, 'ask'); assert.equal(a.order.target, 'artdir');
    await until(() => ev.got.find(e => e.type === 'order' && e.phase === 'answer' && e.agentId === 'cmo' && e.target === 'artdir'));
    assert.equal((await chat(s.base, 'cmo', 'necəsən, bu gün kefin necədir?')).order, null);
  } finally { ev.close(); await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('bədən: işçi öz görünüşünü və yerini bilir (səhifədən gələn yer saxta dəyərlə qırılmır)', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-emr-')); const s = await startServer(dir);
  try {
    const r = await chat(s.base, 'cmo', 'salam', { where: { posture: 'sit', zone: 'öz masası <script>', near: ['Leyla', 'Tural', { x: 1 }], holding: 'fincan' } });
    assert.equal(r.status, 200);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('qaydalar: işçi real insandır (AI olduğunu demir), reklam işindən imtina edir; araşdırma göstərişi də belədir', async () => {
  const src = await readFile(path.join(ROOT, 'server.mjs'), 'utf8');
  assert.match(src, /Sən real insansan\. Heç vaxt süni intellektdən/);
  assert.match(src, /"Sən robotsan\? AI-san\?" kimi sual gəlsə, təəccüblən və insan kimi cavab ver/);
  assert.doesNotMatch(src, /virtual ofis personajı olduğunu|canlandırılan personajsan/);
  assert.match(src, /reklam büdcəsi bölmürsən və tarqetinq ayarlamırsan/);
  assert.doesNotMatch(src, /Ödənişli media işi istənəndə|reklam təcrübəsi/);
});

test('vakansiya: olmayan vəzifə adı ilə vakansiya açmaq olmur', async () => {
  const { offRole } = await import('../public/naming.js');
  const src = await readFile(path.join(ROOT, 'market-career.mjs'), 'utf8');
  assert.match(src, /offRole\(title\)/);
  assert.equal(offRole('PPC mütəxəssisi'), true);
});
