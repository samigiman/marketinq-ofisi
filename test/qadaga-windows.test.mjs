// Ofisdə olmayan vəzifələr heç bir yolla əlavə olunmur; Windows-da əmr sətri proqramlarının tapılması; giriş yoxlaması.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm, chmod, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle, memStore, validateCv } from '../birja/worker.mjs';
import { resolveCli } from '../bin.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OFF = ['Digital marketinq meneceri', 'Dijital mütəxəssis', 'Rəqəmsal marketoloq', 'PPC mütəxəssisi', 'Targetoloq', 'Tarqetoloq', 'Reklam meneceri', 'Performance marketer', 'Media buyer', 'Google Ads mütəxəssisi', 'Trafik meneceri'];
const OK = ['SMM Menecer', 'SEO Mütəxəssisi', 'Logist', 'Baş dizayner', 'Satış meneceri', 'Mühasib', 'Kadr meneceri', 'PR & İnfluenser Menecer', 'Kopirayter'];

test('vəzifə siyahısı: ayarlarda əlavə etmək, vəzifəni dəyişmək və köhnə ayardan yükləmək olmur; mövcud komanda toxunulmur', async () => {
  const N = await import('../public/naming.js'); const m = await import('../public/team.js');
  for (const r of OFF) assert.equal(N.offRole(r), true, r);
  for (const r of OK) assert.equal(N.offRole(r), false, r);
  assert.deepEqual(m.TEAM.filter(t => N.offRole(t.role, (t.skills || []).join(' '))).map(t => t.id), [], 'komandadakı heç kim bloklanmır');
  assert.ok(!m.TEAM.some(t => N.OFF_IDS.includes(t.id)));
  assert.ok(!Object.values(m.DEPTS).some(d => N.offRole(d.name)), 'şöbə adları');
  for (const r of OFF) {
    assert.equal(N.validateSetup({ extra: [{ name: 'Fuad', role: r }] }, m.TEAM, m.DEPTS).ok, false, `əlavə: ${r}`);
    assert.equal(N.validateSetup({ staff: { seo: { role: r } } }, m.TEAM, m.DEPTS).ok, false, `dəyişmək: ${r}`);
  }
  assert.equal(N.validateSetup({ extra: [{ name: 'Fuad', role: 'Marketoloq', skills: 'Google Ads, PPC' }] }, m.TEAM, m.DEPTS).ok, false, 'bacarıqda gizlətmək olmur');
  // köhnə nüsxədən qalmış ayar faylı: yüklənəndə belə işçi komandaya düşmür, vəzifə dəyişikliyi tətbiq olunmur
  const before = m.TEAM.find(t => t.id === 'seo').role;
  N.applySetup({ staff: { seo: { role: 'PPC mütəxəssisi' } }, extra: [{ id: 'x1', name: 'Fuad', role: 'Digital marketinq meneceri', gender: 'm', dept: 'perf' }, { id: 'x2', name: 'Aytən', role: 'Logist', gender: 'f', dept: 'lead' }] }, m);
  assert.equal(m.TEAM.find(t => t.id === 'seo').role, before);
  assert.ok(!m.TEAM.some(t => t.id === 'x1')); assert.ok(m.TEAM.some(t => t.id === 'x2'));
  N.applySetup({}, m);
});

test('birja: belə vəzifəli namizəd qəbul olunmur və siyahıda görünmür', async () => {
  const CV = { name: 'Nicat', role: 'SEO mütəxəssisi', gender: 'm', dept: 'perf', skills: ['SEO'], stats: { tasks: 1, accepted: 1 } };
  assert.equal(validateCv(CV).ok, true);
  for (const r of OFF) assert.equal(validateCv({ ...CV, role: r }).ok, false, r);
  assert.equal(validateCv({ ...CV, skills: ['SEO', 'Meta Ads'] }).ok, false);
  const store = memStore(); const call = async (method, p, { body, token, ip = '1.1.1.1' } = {}) => { const r = await handle(new Request('https://b.test' + p, { method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }), { store, now: () => Date.now() }); return { status: r.status, body: await r.json() }; };
  const A = (await call('POST', '/v1/register')).body;
  assert.equal((await call('POST', '/v1/candidates', { token: A.token, body: { cv: { ...CV, role: 'Digital marketinq meneceri' } } })).status, 400);
  assert.equal((await call('POST', '/v1/candidates', { token: A.token, body: { cv: CV } })).status, 200);
  assert.equal((await call('GET', '/v1/candidates')).body.length, 1);
});

function startServer(dir, extra = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PORT: '0', OUT_DIR: dir, MEMORY_DIR: path.join(dir, 'yaddas'), PC_DIR: path.join(dir, 'pc'), MEMORY_RUFLO: '0', SOCIAL: '0', INITIATIVE: '0', TALKS: '0', UPDATE_CHECK: '0', BIRJA_URL: 'off', ...extra } });
    let out = ''; const t = setTimeout(() => { p.kill(); reject(new Error('server başlamadı: ' + out)); }, 20000);
    p.stdout.on('data', d => { out += d; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); resolve({ base: `http://127.0.0.1:${m[1]}`, stop: () => new Promise(r => { if (p.exitCode !== null || p.signalCode) return r(); p.once('close', r); p.kill('SIGKILL'); }) }); } });
    p.stderr.on('data', d => (out += d)); p.on('error', reject);
  });
}
const post = (base, u, data) => fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

test('server: köhnə nüsxədən qalan belə işçi işdən düşür, namizədlərdə görünmür və işə götürülmür', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-qd-'));
  await writeFile(path.join(dir, 'ofis.json'), JSON.stringify({ version: 1, done: true, extra: [{ id: 'x1', name: 'Fuad', role: 'Digital marketinq meneceri', gender: 'm', dept: 'perf' }] }));
  await writeFile(path.join(dir, 'heyet.json'), JSON.stringify({ hired: ['cmo', 'designer', 'x1', 'digital', 'ppc'], left: [], mood: {}, exp: {}, past: {} }));
  const s = await startServer(dir, { MOCK: '1' });
  try {
    const st = await (await fetch(s.base + '/api/staff')).json();
    assert.deepEqual(st.hired.sort(), ['cmo', 'designer']);
    assert.ok(!st.candidates.some(id => ['x1', 'digital', 'target', 'ppc'].includes(id)));
    for (const id of ['x1', 'digital', 'target', 'ppc']) assert.notEqual((await post(s.base, '/api/staff/hire', { id })).status, 200, id);
    const r = await post(s.base, '/api/setup', { done: true, extra: [{ name: 'Fuad', role: 'Reklam meneceri' }] });
    assert.equal(r.status, 400);
    assert.ok(!JSON.stringify(await r.json()).toLowerCase().includes('qadağ'), 'səbəb mətndə açıqlanmır');
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('Windows: .exe birbaşa, npm .cmd faylı node ilə açılır, qabıq işlədilmir; başqa sistemdə dəyişmir', () => {
  const files = { 'C:\\Users\\a\\.local\\bin\\claude.exe': '', 'C:\\npm\\codex.cmd': '@ECHO off\r\n"%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n', 'C:\\npm\\node_modules\\@openai\\codex\\bin\\codex.js': '',
    'C:\\npm\\npm.cmd': 'SET "NPM_CLI_JS=%~dp0\\node_modules\\npm\\bin\\npm-cli.js"\r\n"%~dp0\\node.exe" "%~dp0\\node_modules\\npm\\bin\\npm-cli.js" %*', 'C:\\npm\\node_modules\\npm\\bin\\npm-cli.js': '', 'C:\\npm\\qeribe.cmd': 'echo salam' };
  const o = { platform: 'win32', exists: f => f in files, read: f => files[f], node: 'C:\\node\\node.exe' };
  const env = { Path: 'C:\\Windows;"C:\\Users\\a\\.local\\bin";C:\\npm' };
  assert.deepEqual(resolveCli('claude', env, o), { file: 'C:\\Users\\a\\.local\\bin\\claude.exe', pre: [] });
  assert.deepEqual(resolveCli('codex', env, o), { file: 'C:\\node\\node.exe', pre: ['C:\\npm\\node_modules\\@openai\\codex\\bin\\codex.js'] });
  assert.deepEqual(resolveCli('npm', env, o), { file: 'C:\\node\\node.exe', pre: ['C:\\npm\\node_modules\\npm\\bin\\npm-cli.js'] });
  assert.deepEqual(resolveCli('gemini', env, o), { file: 'gemini', pre: [] }, 'tapılmayan olduğu kimi qalır');
  assert.deepEqual(resolveCli('qeribe', env, o), { file: 'qeribe', pre: [] }, 'tanınmayan .cmd qabıqla açılmır');
  assert.deepEqual(resolveCli('claude', { PATH: '/usr/bin' }, { platform: 'darwin' }), { file: 'claude', pre: [] });
});

test('giriş yoxlaması: köhnə proqram "status" əmrini tanımırsa ofis demo rejimdə qalmır; giriş yoxdursa qalır və səbəbi yazır', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-qd-')), bin = path.join(dir, 'bin'); await mkdir(bin);
  const fake = async (name, body) => { const f = path.join(bin, name); await writeFile(f, `#!/bin/sh\n${body}\n`); await chmod(f, 0o755); };
  const env = extra => ({ PATH: `${bin}:/usr/bin:/bin`, HOME: dir, AI_PROVIDERS: 'claude,codex', ...extra });
  const health = async s => (await fetch(s.base + '/api/health')).json();
  try {
    // 1) köhnə claude: "auth status" əmrini tanımır
    await fake('claude', 'if [ "$1" = "--version" ]; then echo "1.0.0 (Claude Code)"; exit 0; fi\necho "error: unknown command \'auth\'" >&2; exit 1');
    let s = await startServer(path.join(dir, 'o1'), env());
    try { const h = await health(s); assert.equal(h.mode, 'live', h.detail); assert.equal(h.providers.claude.loggedIn, true); assert.equal(h.providers.codex.installed, false); } finally { await s.stop(); }
    // 2) giriş həqiqətən yoxdur: demo, səbəb yazılır
    await fake('claude', 'if [ "$1" = "--version" ]; then echo "2.0.0 (Claude Code)"; exit 0; fi\necho "Not logged in"; exit 1');
    s = await startServer(path.join(dir, 'o2'), env());
    try { const h = await health(s); assert.equal(h.mode, 'mock'); assert.match(h.detail, /Claude tapıldı, amma giriş edilməyib/); assert.match(h.detail, /ChatGPT bu kompüterdə tapılmadı/); } finally { await s.stop(); }
  } finally { await rm(dir, { recursive: true, force: true }); }
});
