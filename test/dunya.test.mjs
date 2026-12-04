// Öz dünyası: kataloq yoxlaması, vəziyyətin diskdə qalması, limitlər, demo axını HTTP ilə və telefondan icazələr.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLOTS, TYPES, validateSpec, defaultSpec, buildIntent, typeOf } from '../public/world-catalog.js';
import { createWorld } from '../world.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = () => mkdtemp(path.join(tmpdir(), 'ofis-dunya-'));

test('kataloq: standart layihələr keçir, kataloqdan kənar hər şey rədd edilir', () => {
  for (const t of TYPES) for (const p of PLOTS) {
    if (!t.sizes.some(s => ({ S: 1, M: 2, L: 3 })[s] <= ({ S: 1, M: 2, L: 3 })[p.size])) continue;
    const v = validateSpec(defaultSpec(t.id, p.id), { plot: p.id });
    assert.ok(v.ok, `${t.id}@${p.id}: ${v.errors}`);
  }
  const base = defaultSpec('podcast', 'c2', { name: 'Səs otağı' });
  assert.equal(base.name, 'Səs otağı');
  assert.ok(validateSpec({ ...base, name: 'Ulduz Səs Studiyası' }).ok, 'Azərbaycan hərfləri olar');
  const bad = {
    'naməlum növ': { ...base, type: 'kazino' }, 'naməlum fasad': { ...base, facade: 'neon' }, 'naməlum dam': { ...base, roof: 'gable' },
    'çox mərtəbə': { ...base, floors: 3 }, 'sahəyə sığmır': { ...base, plot: 'c1', size: 'M' }, 'uzun ad': { ...base, name: 'a'.repeat(41) },
    'boş ad': { ...base, name: ' ' }, 'yad mebel': { ...base, interior: ['mics', 'racks'] }, 'boş mebel': { ...base, interior: [] },
    'artıq sahə': { ...base, script: 'alert(1)' }, 'uzun məqsəd': { ...base, purpose: 'x'.repeat(201) }, 'uzun hekayə': { ...base, story: 'x'.repeat(401) },
    'AI sözü': { ...base, story: 'Bu studiyanı Claude ilə planlaşdırdıq' }, 'reklam kabineti': { ...base, purpose: 'Meta Ads kabinetində reklam büdcəsi bölmək üçün' },
    'kəsr mərtəbə': { ...base, floors: 1.5 }, 'naməlum palitra': { ...base, palette: 'neon' },
  };
  for (const [why, spec] of Object.entries(bad)) assert.equal(validateSpec(spec).ok, false, why);
  assert.equal(validateSpec(base, { plot: 'c5' }).ok, false, 'ayrılmış sahədən başqası olmaz');
  assert.equal(validateSpec(null).ok, false);
  assert.equal(validateSpec({ ...base, name: 'Studiya <1>' }).spec.name, 'Studiya 1', 'işarələmə çıxarılır');
  // söhbətdən niyyət
  assert.equal(buildIntent('Leyla, ofisin yanında podkast studiyası tikək'), 'podcast');
  assert.equal(buildIntent('binanın yanında kafe açaq'), 'cafe');
  assert.equal(buildIntent('Podkast üçün ssenari yarat'), null, 'adi tapşırıq tikinti deyil');
  assert.equal(buildIntent('kafe haqqında post yaz'), null);
});

const fakeResearch = (spec = null, opts = {}) => async item => {
  if (opts.fail) throw new Error('şəbəkə yoxdur');
  return { brief: `tikinti/${item.type}.md`, spec: typeof spec === 'function' ? spec(item) : spec, demo: opts.demo, story: opts.story || '' };
};
const settle = async (w, id) => { await w.settled(id); return w.get(id); };

test('world: təklif → qəbul → araşdırma → tikinti → hazır; diskdə qalır, yarımçıq iş yenidən başlayanda xəta olur', async () => {
  const dir = await tmp(), file = path.join(dir, 'dunya.json'), events = [];
  const research = fakeResearch(item => ({ ...defaultSpec(item.type, item.plot), name: 'Səs Evi', story: 'Akustik panellər və isti işıq seçdim.' }));
  const w = createWorld({ file, buildMs: 0, emit: e => events.push(e.phase), research, pickBuilder: id => id || 'cmo', names: () => 'Leyla' });
  const p = await w.propose({ type: 'podcast', text: 'podkast studiyası tikək', agentId: 'copy' });
  assert.equal(p.status, 'proposed');
  const a = await w.accept(p.id);
  assert.equal(a.status, 'researching'); assert.ok(PLOTS.some(x => x.id === a.plot));
  const done = await settle(w, p.id);
  assert.equal(done.status, 'built'); assert.equal(done.spec.name, 'Səs Evi'); assert.equal(done.fallback, null); assert.equal(done.agentId, 'copy');
  assert.deepEqual(events, ['proposed', 'researching', 'building', 'built']);
  assert.match(w.placesLine(), /^Ofisin ətrafındakı məkanlar: Səs Evi \(podkast studiyası, Leyla tikib\)\.$/);
  await w.rename(p.id, 'Ulduz Səs Studiyası');
  await w.flush();
  const again = createWorld({ file, buildMs: 0, research });
  assert.equal((await again.state()).items[0].spec.name, 'Ulduz Səs Studiyası');
  // tikinti ortasında dayanma
  const slow = createWorld({ file, buildMs: 60000, research });
  const q = await slow.propose({ type: 'cafe', text: 'kafe' }).catch(e => e);
  assert.ok(q.id, 'pickBuilder olmasa da təklif yazılır');
  await assert.rejects(slow.accept(q.id), /boş işçi yoxdur/);
  const slow2 = createWorld({ file, buildMs: 60000, research, pickBuilder: () => 'cmo' });
  await slow2.accept(q.id);
  await new Promise(r => setTimeout(r, 30));
  await slow2.flush();
  assert.equal(JSON.parse(await readFile(file, 'utf8')).items.find(x => x.id === q.id).status, 'building');
  const restarted = createWorld({ file, buildMs: 0, research });
  const st = await restarted.state();
  assert.equal(st.items.find(x => x.id === q.id).status, 'error', 'yarımçıq tikinti xəta olur');
  assert.equal(st.limits.running, null, 'kilid qalmır');
  await rm(dir, { recursive: true, force: true });
});

test('world: etibarsız və ya alınmayan araşdırma kataloq standartı ilə tikilir və bu açıq qeyd olunur', async () => {
  const dir = await tmp();
  const make = research => createWorld({ file: path.join(dir, `${Math.random()}.json`), buildMs: 0, dailyCap: 0, research, pickBuilder: () => 'cmo' });
  for (const [research, why] of [[fakeResearch({ type: 'podcast', facade: 'neon', name: 'X' }), /kataloqa uyğun gəlmədi/], [fakeResearch(null, { fail: true }), /Araşdırma alınmadı/], [fakeResearch(null), /layihə gəlmədi/]]) {
    const w = make(research);
    const p = await w.propose({ type: 'gym', text: 'idman zalı' });
    await w.accept(p.id);
    const done = await settle(w, p.id);
    assert.equal(done.status, 'built');
    assert.match(done.fallback, why);
    assert.equal(done.spec.type, 'gym'); assert.equal(done.spec.name, typeOf('gym').az);
    assert.ok(validateSpec(done.spec, { plot: done.plot }).ok);
  }
  // demo: standart layihə, xəbərdarlıq yoxdur
  const demo = make(fakeResearch(null, { demo: true, story: 'Nümunələrə baxdım.' }));
  const p = await demo.propose({ type: 'cafe', text: 'kafe' });
  await demo.accept(p.id);
  const done = await settle(demo, p.id);
  assert.equal(done.fallback, null); assert.equal(done.spec.story, 'Nümunələrə baxdım.');
  await rm(dir, { recursive: true, force: true });
});

test('world: limitlər — bir tikinti, gündəlik hədd, sahə sayı, cavabsız təkliflər; sökmə sahəni boşaldır', async () => {
  const dir = await tmp();
  let release;
  const gate = new Promise(r => { release = r; });
  const w = createWorld({ file: path.join(dir, 'a.json'), buildMs: 0, dailyCap: 2, research: async () => { await gate; return { spec: null, demo: true }; }, pickBuilder: () => 'cmo' });
  const a = await w.propose({ type: 'cafe', text: 'kafe' }), b = await w.propose({ type: 'park', text: 'park' }), c = await w.propose({ type: 'gym', text: 'zal' });
  await w.accept(a.id);
  await assert.rejects(w.accept(b.id), e => e.code === 409 && /tikilir/.test(e.message));
  release(); await w.settled(a.id);
  await w.accept(b.id); await w.settled(b.id);
  await assert.rejects(w.accept(c.id), e => e.code === 429);
  await assert.rejects(w.propose({ type: 'kazino', text: 'x' }), /kataloqda yoxdur/);
  await assert.rejects(w.propose({ text: 'nəsə edək' }), /Hansı məkanı/);
  await assert.rejects(w.propose({ type: 'cafe', text: 'Claude üçün kafe' }), /dünyasına uyğun deyil/);
  await w.reject(c.id);
  await assert.rejects(w.accept(c.id), e => e.code === 409);
  // sahələr dolanda yeni bina yoxdur
  const full = createWorld({ file: path.join(dir, 'b.json'), buildMs: 0, dailyCap: 0, pendingCap: 50, research: fakeResearch(null, { demo: true }), pickBuilder: () => 'cmo' });
  const ids = [];
  for (let i = 0; i < PLOTS.length; i++) { const p = await full.propose({ type: 'park', text: 'park' }); await full.accept(p.id); await full.settled(p.id); ids.push(p.id); }
  assert.equal((await full.state()).limits.built, PLOTS.length);
  await assert.rejects(full.propose({ type: 'park', text: 'park' }), e => e.code === 409);
  await full.demolish(ids[0]);
  const st = await full.state();
  assert.equal(st.limits.built, PLOTS.length - 1); assert.ok(!st.items.some(x => x.id === ids[0]));
  assert.ok((await full.propose({ type: 'park', text: 'park' })).id, 'sökülən sahə yenidən boşdur');
  // cavabsız təklif həddi
  const many = createWorld({ file: path.join(dir, 'c.json'), pendingCap: 2, research: fakeResearch(), pickBuilder: () => 'cmo' });
  await many.propose({ type: 'cafe', text: 'a' }); await many.propose({ type: 'cafe', text: 'b' });
  await assert.rejects(many.propose({ type: 'cafe', text: 'c' }), e => e.code === 429);
  await rm(dir, { recursive: true, force: true });
});

/* ---------------- HTTP: demo server ---------------- */
function startServer(dir, extra = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, MOCK: '1', PORT: '0', OUT_DIR: dir, MEMORY_DIR: path.join(dir, 'yaddas'), PC_DIR: path.join(dir, 'pc'), MOCK_DELAY: '0', MEMORY_RUFLO: '0',
        SOCIAL: '0', INITIATIVE: '0', STUDY: '0', BIRJA_URL: 'off', UPDATE_CHECK: '0', WORLD_BUILD_MS: '150', ...extra } });
    let out = ''; const t = setTimeout(() => { p.kill(); reject(new Error('server başlamadı: ' + out)); }, 15000);
    p.stdout.on('data', d => { out += d; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); resolve({ base: `http://127.0.0.1:${m[1]}`, stop: () => new Promise(r => { if (p.exitCode !== null || p.signalCode) return r(); p.once('close', r); p.kill('SIGKILL'); }) }); } });
    p.stderr.on('data', d => (out += d)); p.on('error', reject);
  });
}
const call = async (base, url, data) => {
  const r = await fetch(base + url, data === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  return { status: r.status, body: await r.json().catch(() => ({})), headers: r.headers };
};
async function until(base, pred, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const w = (await call(base, '/api/world')).body;
    const hit = w.items.find(pred);
    if (hit) return hit;
    if (Date.now() > end) throw new Error('gözlənilən vəziyyət gəlmədi: ' + JSON.stringify(w.items.map(x => [x.type, x.status])));
    await new Promise(r => setTimeout(r, 40));
  }
}

test('demo HTTP: təklif → qəbul → araşdırma → tikildi, ad dəyişmə, sökmə, söhbətdən və təşəbbüsdən tikinti', async () => {
  const dir = await tmp(), s = await startServer(dir, { WORLD_DAILY: '3' });
  try {
    const w0 = (await call(s.base, '/api/world')).body;
    assert.equal(w0.plots.length, PLOTS.length); assert.equal(w0.items.length, 0); assert.equal(w0.limits.daily, 3);
    assert.equal((await call(s.base, '/api/world/propose', { type: 'kazino', text: 'x' })).status, 400);
    assert.equal((await call(s.base, '/api/world/propose', { type: 'cafe', text: 'x', agentId: 'analyst' })).status, 409, 'işə götürülməyən işçi');
    const p = await call(s.base, '/api/world/propose', { type: 'podcast', text: 'Müştərilərlə podkast üçün studiya', agentId: 'copy' });
    assert.equal(p.status, 200); assert.equal(p.body.status, 'proposed');
    const a = await call(s.base, `/api/world/${p.body.id}/accept`, {});
    assert.equal(a.status, 200); assert.equal(a.body.status, 'researching');
    assert.equal((await call(s.base, `/api/world/${p.body.id}/accept`, {})).status, 409);
    await until(s.base, x => x.id === p.body.id && x.status === 'building');
    const built = await until(s.base, x => x.id === p.body.id && x.status === 'built');
    assert.equal(built.spec.type, 'podcast'); assert.equal(built.agentId, 'copy');
    assert.match(built.brief, /^tikinti\/podkast-studiyasi-[a-z0-9]+\.md$/);
    const brief = await call(s.base, `/api/pc/file?id=copy&f=${encodeURIComponent(built.brief)}`);
    assert.equal(brief.status, 200); assert.match(brief.body.text, /Podkast studiyası/);
    // ad dəyişmə
    assert.equal((await call(s.base, `/api/world/${p.body.id}/rename`, { name: 'x'.repeat(41) })).status, 400);
    const r = await call(s.base, `/api/world/${p.body.id}/rename`, { name: 'Ulduz Səs Studiyası' });
    assert.equal(r.status, 200); assert.equal(r.body.spec.name, 'Ulduz Səs Studiyası');
    // söhbətdən: Rəhbər istəyir → dərhal araşdırma
    const chat = await fetch(s.base + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agentId: 'marketer', message: 'Ofisin yanında kiçik kafe tikək' }) });
    const order = JSON.parse(decodeURIComponent(chat.headers.get('x-order')));
    await chat.text();
    assert.equal(order.action, 'build'); assert.equal(order.status, 'started');
    const cafe = await until(s.base, x => x.type === 'cafe' && x.status === 'built');
    assert.equal(cafe.by, 'boss');
    // təşəbbüs: işçi özü tikinti təklif edir, təklif kartından qəbul olunur
    const idea = await call(s.base, '/api/ideas/generate', { kind: 'world' });
    assert.equal(idea.status, 200); assert.match(idea.body.text, /^Tikinti təklifi:/); assert.equal(idea.body.kind, 'world');
    const proposal = (await call(s.base, '/api/world')).body.items.find(x => x.id === idea.body.ref);
    assert.equal(proposal.status, 'proposed'); assert.equal(proposal.by, 'staff'); assert.equal(proposal.ideaId, idea.body.id);
    const res = await call(s.base, '/api/ideas/resolve', { id: idea.body.id, verdict: 'accept' });
    assert.equal(res.status, 200); assert.equal(res.body.idea.status, 'accepted');
    await until(s.base, x => x.id === proposal.id && x.status === 'built');
    // gündəlik hədd (3): dördüncü qəbul 429
    const fourth = await call(s.base, '/api/world/propose', { type: 'park', text: 'park' });
    assert.equal((await call(s.base, `/api/world/${fourth.body.id}/accept`, {})).status, 429);
    assert.equal((await call(s.base, `/api/world/${fourth.body.id}/reject`, {})).status, 200);
    // sökmə
    const d = await call(s.base, `/api/world/${p.body.id}/demolish`, {});
    assert.equal(d.status, 200); assert.equal(d.body.status, 'demolished');
    const after = (await call(s.base, '/api/world')).body;
    assert.ok(!after.items.some(x => x.id === p.body.id)); assert.equal(after.limits.built, 2);
    assert.equal((await call(s.base, '/api/world/nope/accept', {})).status, 404);
    // diskdə
    const saved = JSON.parse(await readFile(path.join(dir, 'dunya.json'), 'utf8'));
    assert.equal(saved.items.find(x => x.id === p.body.id).status, 'demolished');
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

// Tunel sorğusu (telefon): başqa Host və yönləndirmə başlığı
const HOST = 'ofis.example', ORIGIN = 'https://ofis.example';
const far = (base, method, p, { cookie, data, headers = {} } = {}) => new Promise((res, rej) => {
  const u = new URL(base + p), body = data === undefined ? '' : JSON.stringify(data);
  const h = { host: HOST, 'x-forwarded-for': '203.0.113.9', 'x-forwarded-proto': 'https', ...(method !== 'GET' ? { origin: ORIGIN } : {}), ...(cookie ? { cookie } : {}),
    ...(body ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } : {}), ...headers };
  const r = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: h },
    x => { let b = ''; x.on('data', d => (b += d)); x.on('end', () => res({ status: x.statusCode, body: b, headers: x.headers })); });
  r.on('error', rej); r.end(body);
});

test('telefondan: redaktor tikinti edə bilir, baxış hesabı və Ulduzgram şifrəsi heç nəyi dəyişə bilmir', async () => {
  const dir = await tmp();
  await writeFile(path.join(dir, 'ofis.json'), JSON.stringify({ version: 1, done: true }));
  const s = await startServer(dir, { SOCIAL_PASSWORD: 'sosial-sifre' });
  try {
    const local = data => call(s.base, '/api/setup/remote', data);
    const viewer = await local({ action: 'account-create', username: 'watcher', role: 'viewer' });
    const editor = await local({ action: 'account-create', username: 'manager', role: 'editor' });
    assert.equal(viewer.status, 200); assert.equal(editor.status, 200);
    const login = async (username, password) => (await far(s.base, 'POST', '/api/login', { data: { username, password } })).headers['set-cookie'][0].split(';')[0];
    const watch = await login('watcher', viewer.body.password), boss = await login('manager', editor.body.password);
    // redaktor (Rəhbərin sessiyası): baxır və tikir
    assert.equal((await far(s.base, 'GET', '/api/world', { cookie: boss })).status, 200);
    const p = await far(s.base, 'POST', '/api/world/propose', { cookie: boss, data: { type: 'park', text: 'kiçik park' } });
    assert.equal(p.status, 200, p.body);
    const id = JSON.parse(p.body).id;
    // baxış hesabı: nə oxuya, nə dəyişə bilər
    assert.equal((await far(s.base, 'POST', `/api/world/${id}/accept`, { cookie: watch })).status, 403);
    assert.equal((await far(s.base, 'POST', '/api/world/propose', { cookie: watch, data: { type: 'cafe', text: 'kafe' } })).status, 403);
    // Ulduzgram şifrəsi ofisi açmır
    const basic = { authorization: 'Basic ' + Buffer.from('rehber:sosial-sifre').toString('base64') };
    assert.notEqual((await far(s.base, 'GET', '/api/world', { headers: basic })).status, 200);
    assert.notEqual((await far(s.base, 'POST', `/api/world/${id}/accept`, { headers: basic })).status, 200);
    // girişsiz heç nə
    assert.equal((await far(s.base, 'POST', `/api/world/${id}/accept`)).status, 401);
    assert.equal((await call(s.base, '/api/world')).body.items.find(x => x.id === id).status, 'proposed', 'icazəsiz sorğular heç nəyi dəyişmədi');
    assert.equal((await far(s.base, 'POST', `/api/world/${id}/accept`, { cookie: boss })).status, 200);
    assert.equal((await far(s.base, 'POST', '/api/world/x/demolish', { cookie: boss })).status, 403, 'naməlum yol icazə siyahısında deyil');
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});
