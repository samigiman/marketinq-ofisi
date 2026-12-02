// Şəkil: SVG təmizlənməsi, açarla yaratma (saxta fetch), mənbə sırası, açarın gizli qalması; serverdə demo axını.
// Real şəkil xidməti, real Codex və real Drive çağırılmır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createImages, sanitizeSvg, isPng } from '../images.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);
const OK_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080"><rect width="1080" height="1080" fill="#1f5f4a"/><text x="100" y="200">Salam</text></svg>';

test('SVG təmizlənməsi: təmiz dizayn keçir, skript, hadisə, kənar istinad və foreignObject rədd olunur', () => {
  assert.equal(sanitizeSvg('Budur:\n```svg\n' + OK_SVG + '\n```'), OK_SVG, 'ətrafdakı mətn atılır');
  assert.match(sanitizeSvg('<svg viewBox="0 0 10 10"><rect/></svg>'), /xmlns=/, 'xmlns əlavə olunur');
  for (const bad of ['<svg viewBox="0 0 1 1"><script>alert(1)</script></svg>', '<svg viewBox="0 0 1 1" onload="x()"><rect/></svg>',
    '<svg viewBox="0 0 1 1"><image href="https://pis.example/a.png"/></svg>', '<svg viewBox="0 0 1 1"><foreignObject><b>x</b></foreignObject></svg>',
    '<svg viewBox="0 0 1 1"><a href="javascript:alert(1)"><rect/></a></svg>', '<svg viewBox="0 0 1 1"><rect style="fill:url(https://pis.example/x)"/></svg>',
    '<svg viewBox="0 0 1 1"><style>@import "https://pis.example/a.css";</style></svg>', '<svg><rect/></svg>', 'svg yoxdur'])
    assert.throws(() => sanitizeSvg(bad), undefined, bad);
});

test('şəkil mənbələri: açar əvvəl, sonra abunəlik; açar görünmür, fayl 0600; xəta mətnində açar yoxdur', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-sekil-')); const keyFile = path.join(dir, 'acar.json');
  const calls = [];
  const fetchImpl = async (u, o) => {
    calls.push([u, o.headers]);
    if (u.includes('openai.com')) return o.headers.authorization.includes('pis') ? { ok: false, status: 401, json: async () => ({ error: { message: 'Incorrect API key sk-pisAcarPisAcarPisAcar123' } }) } : { ok: true, status: 200, json: async () => ({ data: [{ b64_json: PNG.toString('base64') }] }) };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'x' }, { inlineData: { data: PNG.toString('base64') } }] } }] }) };
  };
  try {
    const im = createImages({ keyFile, fetchImpl, codexAvailable: () => false });
    assert.equal(im.view().any, false);
    await assert.rejects(im.generate({ prompt: 'x' }), /mənbə yoxdur/);
    await assert.rejects(im.setKey('openai', 'qısa'), /düzgün görünmür/);
    await assert.rejects(im.setKey('başqa', 'a'.repeat(40)), /Naməlum/);
    await im.setKey('gemini', 'AIza' + 'g'.repeat(35));
    assert.equal(JSON.stringify(im.view()).includes('AIza'), false, 'açar görünüşdə yoxdur');
    assert.equal((await stat(keyFile)).mode & 0o777, 0o600);
    let r = await im.generate({ prompt: 'yaşıl fincan' });
    assert.equal(r.via, 'gemini'); assert.ok(isPng(r.png)); assert.ok(calls.at(-1)[1]['x-goog-api-key']);
    await im.setKey('openai', 'sk-' + 'pis'.repeat(10)); // OpenAI rədd edir: Gemini-yə keçir
    r = await im.generate({ prompt: 'yaşıl fincan' }); assert.equal(r.via, 'gemini');
    await im.setKey('gemini', '');
    await assert.rejects(im.generate({ prompt: 'x' }), e => /açar qəbul olunmadı/.test(e.message) && !/sk-pis/.test(e.message));
    await im.setKey('openai', 'sk-' + 'yaxsi'.repeat(8));
    assert.equal((await im.generate({ prompt: 'x' })).via, 'openai');
    assert.deepEqual(createImages({ keyFile, fetchImpl }).view().openai, true, 'yenidən açılanda açar qalır');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

function startServer(dir, extra = {}) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, MOCK: '1', PORT: '0', OUT_DIR: dir, MEMORY_DIR: path.join(dir, 'yaddas'), PC_DIR: path.join(dir, 'pc'), MOCK_DELAY: '0', MEMORY_RUFLO: '0', SOCIAL: '0', INITIATIVE: '0', ...extra };
    delete env.OPENAI_API_KEY; delete env.GEMINI_API_KEY;
    const p = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
    let out = ''; const t = setTimeout(() => { p.kill(); reject(new Error('server başlamadı: ' + out)); }, 15000);
    p.stdout.on('data', d => { out += d; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); resolve({ base: `http://127.0.0.1:${m[1]}`, stop: () => new Promise(r => { if (p.exitCode !== null || p.signalCode) return r(); p.once('close', r); p.kill('SIGKILL'); }) }); } });
    p.stderr.on('data', d => (out += d)); p.on('error', reject);
  });
}
const post = (base, u, data) => fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
const until = async (fn, ms = 8000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('vaxt bitdi'); await new Promise(r => setTimeout(r, 50)); } };

test('server (demo): dizayn hazırlanır, SVG sərt CSP ilə verilir, PNG qəbul olunur, Drive demo, açar gizli qalır', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-sekil-')); const s = await startServer(dir);
  try {
    assert.equal((await post(s.base, '/api/image', { agentId: 'designer', brief: '', kind: 'vector' })).status, 400);
    assert.equal((await post(s.base, '/api/image', { agentId: 'designer', brief: 'x', kind: 'foto' })).status, 400);
    assert.equal((await post(s.base, '/api/image', { agentId: 'seo', brief: 'x', kind: 'vector' })).status, 409, 'işə götürülməyib');
    const r = await (await post(s.base, '/api/image', { agentId: 'designer', brief: 'Yay endirimi <b>posteri</b>', kind: 'vector', format: 'story' })).json();
    assert.equal(r.image.status, 'running'); assert.equal(r.image.dept, 'creative'); assert.equal(r.image.format, 'story');
    const done = await until(async () => (await (await fetch(s.base + '/api/images')).json()).images.find(i => i.id === r.image.id && i.status === 'done'));
    assert.equal(done.svg, true); assert.equal(done.png, false); assert.equal(done.demo, true);
    const f = await fetch(`${s.base}/api/image/file?id=${done.id}&f=svg`);
    assert.match(f.headers.get('content-type'), /svg/); assert.match(f.headers.get('content-security-policy'), /default-src 'none'/);
    const svg = await f.text(); assert.match(svg, /viewBox="0 0 1080 1920"/); assert.ok(!svg.includes('<b>'), 'mətn qaçırılıb'); assert.equal(sanitizeSvg(svg), svg);
    assert.equal((await fetch(`${s.base}/api/image/file?id=${done.id}&f=png`)).status, 404);
    // brauzerin göndərdiyi PNG
    const up = (b, id = done.id) => fetch(`${s.base}/api/image/png?id=${id}`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: b });
    assert.equal((await up(Buffer.from('<html>'))).status, 415);
    assert.equal((await up(PNG, 'yoxdur')).status, 404);
    assert.equal((await up(PNG)).status, 200);
    assert.ok(isPng(Buffer.from(await (await fetch(`${s.base}/api/image/file?id=${done.id}&f=png`)).arrayBuffer())));
    // Drive (demo: heç nə göndərilmir), şöbə qovluğu
    const d = await (await post(s.base, '/api/image/drive', { id: done.id })).json();
    assert.equal(d.demo, true); assert.match(d.folder, /ofisi \/ Kreativ/);
    // AI şəkli demo rejimdə nümunədir
    const a = await (await post(s.base, '/api/image', { agentId: 'designer', brief: 'Qəhvə fincanı', kind: 'ai' })).json();
    await until(async () => (await (await fetch(s.base + '/api/images')).json()).images.find(i => i.id === a.image.id && i.status === 'done' && i.demo));
    // açar: yazılır, amma heç bir cavabda görünmür
    const key = 'sk-' + 'gizli'.repeat(8);
    const k = await (await post(s.base, '/api/setup/imagekey', { provider: 'openai', key })).json();
    assert.equal(k.images.openai, true);
    for (const u of ['/api/setup', '/api/images', '/api/health']) assert.equal((await (await fetch(s.base + u)).text()).includes('gizli'), false, u);
    assert.equal(JSON.parse(await readFile(path.join(dir, 'sekil-acar.json'), 'utf8')).openai, key);
    assert.equal((await (await post(s.base, '/api/setup/imagekey', { provider: 'openai', key: '' })).json()).images.openai, false);
    // yenidən başlayanda siyahı qalır
    await s.stop(); const s2 = await startServer(dir);
    try { assert.ok((await (await fetch(s2.base + '/api/images')).json()).images.some(i => i.id === done.id && i.png)); } finally { await s2.stop(); }
  } finally { await s.stop().catch(() => {}); await rm(dir, { recursive: true, force: true }); }
});

test('Ulduzgram şəkli: yalnız JPEG, yalnız mövcud təzə posta və bir dəfə; lentdə img görünür', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-sekil-')); const s = await startServer(dir, { SOCIAL: '1', SOCIAL_TICK: '3600' });
  try {
    await post(s.base, '/api/staff/hire', { id: 'analyst' });
    const p = await until(async () => (await (await fetch(s.base + '/api/social/feed')).json()).find(x => x.author === 'analyst'), 12000);
    assert.ok(!p.img);
    const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
    const up = (id, b) => fetch(`${s.base}/api/social/photo?id=${id}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: b });
    assert.equal((await up(p.id, PNG)).status, 415);
    assert.equal((await up('../../x', JPG)).status, 400);
    assert.equal((await up('yoxdur1', JPG)).status, 409);
    assert.equal((await fetch(`${s.base}/api/social/photo?id=${p.id}`)).status, 404);
    assert.equal((await up(p.id, JPG)).status, 200);
    assert.equal((await up(p.id, JPG)).status, 409, 'ikinci dəfə olmaz');
    const g = await fetch(`${s.base}/api/social/photo?id=${p.id}`);
    assert.equal(g.headers.get('content-type'), 'image/jpeg'); assert.equal((await g.arrayBuffer()).byteLength, JPG.length);
    assert.equal((await (await fetch(s.base + '/api/social/feed')).json()).find(x => x.id === p.id).img, true);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('şirkətin Drive qovluğu: siyahı (demo), ayar saxlanır, göndərilən şəkil həmin qovluğa yazılır', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-sekil-')); const s = await startServer(dir);
  try {
    const l = await (await fetch(s.base + '/api/setup/drive')).json();
    assert.equal(l.demo, true); assert.ok(l.folders.length >= 2 && l.folders.every(f => f.id && f.name));
    const set = await (await post(s.base, '/api/setup', { done: true, company: 'My Group', drive: { folderId: '1AbCdEfGhIjKlMnOpQrStUv', folderName: 'My Group işləri', auto: true } })).json();
    assert.deepEqual(set.drive, { folderId: '1AbCdEfGhIjKlMnOpQrStUv', folderName: 'My Group işləri', auto: true });
    const r = await (await post(s.base, '/api/image', { agentId: 'designer', brief: 'Poster', kind: 'vector' })).json();
    const done = await until(async () => (await (await fetch(s.base + '/api/images')).json()).images.find(i => i.id === r.image.id && i.status === 'done'));
    assert.match((await (await post(s.base, '/api/image/drive', { id: done.id })).json()).folder, /^My Group işləri \/ /);
    assert.equal((await post(s.base, '/api/setup', { done: true, drive: { folderId: 'x' } })).status, 400);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});
