// İki ofis bir birja ilə (birja Worker-i node http-də, yaddaşda saxlama): A işçini çıxarıb birjaya göndərir,
// B onu işə götürür, A-da o artıq namizəd deyil. Real model və real Cloudflare çağırılmır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle, memStore } from '../birja/worker.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function birjaServer() {
  const store = memStore();
  const srv = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await handle(new Request('http://birja.test' + req.url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), { store });
    res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(await r.text());
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise(x => srv.close(x)) })));
}
async function office(birjaUrl, extra = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-birja-'));
  const p = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, MOCK: '1', PORT: '0', OUT_DIR: path.join(dir, 'out'), MEMORY_DIR: path.join(dir, 'mem'), PC_DIR: path.join(dir, 'pc'), MEMORY_RUFLO: '0',
      SOCIAL: '0', INITIATIVE: '0', TALKS: '0', BIRJA_URL: birjaUrl, BIRJA_SYNC_MS: '400', ...extra } });
  const base = await new Promise((resolve, reject) => {
    let out = ''; const t = setTimeout(() => { p.kill(); reject(new Error('server başlamadı: ' + out)); }, 20000);
    p.stdout.on('data', d => { out += d; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); resolve(`http://127.0.0.1:${m[1]}`); } });
    p.stderr.on('data', d => (out += d));
  });
  return { dir, base, stop: async () => { await new Promise(r => { p.once('close', r); p.kill('SIGKILL'); }); await rm(dir, { recursive: true, force: true }); } };
}
const post = (base, url, data) => fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
const get = (base, url) => fetch(base + url).then(r => r.json());

test('birja: A Nicatı çıxarıb göndərir, B götürür (ad toqquşması → yeni ad), A-da artıq namizəd deyil; geri götürülən birjadan çəkilir', async () => {
  const bj = await birjaServer();
  const A = await office(bj.url), B = await office(bj.url);
  try {
    await post(A.base, '/api/setup', { done: true, company: 'Myshops' });
    assert.equal((await post(A.base, '/api/staff/hire', { id: 'seo' })).status, 200);
    const fired = await (await post(A.base, '/api/staff/fire', { id: 'seo', market: true, showCompany: true, reference: 'Səliqəli və vaxtında işləyir.' })).json();
    assert.equal(fired.marketResult?.ok, true, JSON.stringify(fired.marketResult));
    assert.ok(fired.market.seo && !fired.market.seo.claimed);
    assert.ok(fired.candidates.includes('seo'), 'götürülənə qədər A-da da namizəddir');
    const reg = JSON.parse(await readFile(path.join(A.dir, 'out', 'birja.json'), 'utf8'));
    assert.match(reg.token, /^[a-f0-9]{32}\./, 'açar diskdədir');

    // B birjada görür
    const m = await get(B.base, '/api/market');
    assert.equal(m.enabled, true);
    const c = m.candidates.find(x => x.cv.role === 'SEO Mütəxəssisi' || x.cv.name === 'Nicat');
    assert.ok(c, JSON.stringify(m.candidates.map(x => x.cv.name)));
    assert.equal(c.cv.prevCompany, 'Myshops'); assert.equal(c.cv.reference, 'Səliqəli və vaxtında işləyir.');
    assert.ok(!c.cv.knowledge && !c.cv.persona?.view, 'model xülasəsi və persona paylaşılmır');
    // birjaya xarakter getmir, yalnız bacarıq bazası
    for (const k of ['bio', 'age', 'from', 'fear', 'quirk', 'vibe', 'voice', 'likes', 'goal']) assert.equal(c.cv.persona?.[k], undefined, `persona.${k} getməməlidir`);
    assert.equal((await get(A.base, '/api/market')).candidates.length, 0, 'A öz namizədini görmür');
    // B-də öz Nicatı var: ad toqquşması
    const dup = await post(B.base, '/api/market/hire', { id: c.id });
    assert.equal(dup.status, 409); assert.equal((await dup.json()).needName, true);
    const badName = await post(B.base, '/api/market/hire', { id: c.id, name: 'Nihad2' });
    assert.equal(badName.status, 409, 'səhv ad götürməzdən əvvəl rədd olunur');
    assert.ok((await get(B.base, '/api/market')).candidates.some(x => x.id === c.id), 'namizəd itmir');
    const hired = await (await post(B.base, '/api/market/hire', { id: c.id, name: 'Nihad', traits: ['sakit', 'analitik'] })).json();
    assert.equal(hired.id, 'x1'); assert.equal(hired.name, 'Nihad');
    assert.ok(hired.staff.hired.includes('x1'));
    const sv = await get(B.base, '/api/setup');
    const x1 = sv.extra.find(x => x.id === 'x1');
    assert.equal(x1.from, 'birja'); assert.equal(x1.prev, 'Myshops'); assert.equal(x1.persona?.bio, undefined, 'əvvəlki xarakter gəlmir'); assert.deepEqual(x1.traits, ['sakit', 'analitik'], 'xarakteri yeni ofis seçir');
    const mem = await readFile(path.join(B.dir, 'mem', 'x1.jsonl'), 'utf8');
    assert.match(mem, /Əvvəl Myshops şirkətində/); assert.match(mem, /Səliqəli və vaxtında işləyir/);
    // sehrbaz yadda saxlayanda birjadan gələn persona itmir
    await post(B.base, '/api/setup', { done: true, extra: [{ id: 'x1', name: 'Nihad', role: x1.role, gender: 'm' }] });
    assert.equal((await get(B.base, '/api/setup')).extra[0].from, 'birja');
    assert.deepEqual((await get(B.base, '/api/setup')).extra[0].traits, ['sakit', 'analitik'], 'seçilmiş xasiyyət də itmir');
    // ikinci ofis eyni namizədi götürə bilməz
    assert.equal((await post(B.base, '/api/market/hire', { id: c.id, name: 'Nadir' })).status, 409);

    // A sinxronlaşır: Nicat başqa şirkətdə işləyir
    let st;
    for (let i = 0; i < 40; i++) { st = await get(A.base, '/api/staff'); if (st.market.seo?.claimed) break; await new Promise(r => setTimeout(r, 200)); }
    assert.equal(st.market.seo.claimed, true);
    assert.ok(!st.candidates.includes('seo'));
    assert.equal((await post(A.base, '/api/staff/hire', { id: 'seo' })).status, 409);

    // geri götürülən birjadan çəkilir
    await post(A.base, '/api/staff/hire', { id: 'pr' });
    await post(A.base, '/api/staff/fire', { id: 'pr', market: true });
    const publicPr = (await get(B.base, '/api/market')).candidates.find(x => x.cv.role.includes('PR'));
    assert.ok(publicPr);
    assert.ok(!publicPr.cv.prevCompany, 'şirkət adı ayrıca təsdiq tələb edir');
    await post(A.base, '/api/staff/hire', { id: 'pr' });
    await new Promise(r => setTimeout(r, 200));
    assert.ok(!(await get(B.base, '/api/market')).candidates.some(x => x.cv.role.includes('PR')));
    // birjasız çıxarma əvvəlki kimi
    await post(A.base, '/api/staff/hire', { id: 'brand' });
    const plain = await (await post(A.base, '/api/staff/fire', { id: 'brand' })).json();
    assert.equal(plain.marketResult, undefined);
  } finally { await A.stop(); await B.stop(); await bj.close(); }
});

test('birja qoşulmayıbsa: funksiya gizlidir, çıxarma əvvəlki kimi işləyir', async () => {
  const A = await office('');
  try {
    assert.equal((await get(A.base, '/api/market')).enabled, false);
    await post(A.base, '/api/staff/hire', { id: 'seo' });
    const r = await (await post(A.base, '/api/staff/fire', { id: 'seo', market: true })).json();
    assert.equal(r.marketResult, undefined);
    assert.ok(r.candidates.includes('seo'));
  } finally { await A.stop(); }
});

test('birja ünvanı: mühit dəyişəni yoxdursa ilkin ortaq ünvan; sehrbazda boş ünvan söndürür; off söndürür', async () => {
  // BIRJA_URL mühitdən tam çıxarılır ki, ilkin ünvan görünsün (şəbəkəyə müraciət yoxdur: yalnız setupView oxunur)
  const env = { ...process.env }; delete env.BIRJA_URL;
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-birja-'));
  const p = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...env, MOCK: '1', PORT: '0', OUT_DIR: path.join(dir, 'out'), MEMORY_DIR: path.join(dir, 'mem'), PC_DIR: path.join(dir, 'pc'), MEMORY_RUFLO: '0', SOCIAL: '0', INITIATIVE: '0', TALKS: '0', BIRJA_SYNC_MS: '600000' } });
  const base = await new Promise((resolve, reject) => { let out = ''; const t = setTimeout(() => reject(new Error(out)), 20000);
    p.stdout.on('data', d => { out += d; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); resolve(`http://127.0.0.1:${m[1]}`); } }); });
  try {
    let v = await get(base, '/api/setup');
    assert.equal(v.birja.fromEnv, false);
    assert.equal(v.birja.enabled, true);
    assert.equal(v.birja.url, v.birja.default);
    assert.match(v.birja.default, /^https:\/\/marketinq-birja\./);
    await post(base, '/api/setup', { done: true, birja: { url: '' } });
    v = await get(base, '/api/setup');
    assert.equal(v.birja.enabled, false, 'boş ünvan: söndürülüb');
    assert.equal((await get(base, '/api/market')).enabled, false);
    // sehrbaz başqa sahəni saxlayanda (birja göndərmədən) söndürülmüş qalır
    await post(base, '/api/setup', { done: true, company: 'Myshops' });
    assert.equal((await get(base, '/api/setup')).birja.enabled, false);
  } finally { await new Promise(r => { p.once('close', r); p.kill('SIGKILL'); }); await rm(dir, { recursive: true, force: true }); }
});
