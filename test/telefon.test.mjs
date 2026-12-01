// Telefondan idarə: ilkin bağlıdır; REMOTE_CONTROL=1 + OFFICE_PASSWORD ilə şifrəli giriş, kuki sessiyası,
// uzaqdan yalnız icazəli əməllər (ayarlar, abunəlik, loqo, Drive yalnız ofisin kompüterindən).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function startServer(dir, extra = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, MOCK: '1', PORT: '0', OUT_DIR: dir, MEMORY_DIR: path.join(dir, 'yaddas'), PC_DIR: path.join(dir, 'pc'), MOCK_DELAY: '0', MEMORY_RUFLO: '0', SOCIAL: '0', INITIATIVE: '0', ...extra } });
    let out = ''; const t = setTimeout(() => { p.kill(); reject(new Error('server başlamadı: ' + out)); }, 15000);
    p.stdout.on('data', d => { out += d; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); resolve({ base: `http://127.0.0.1:${m[1]}`, stop: () => new Promise(r => { p.once('close', r); p.kill('SIGKILL'); }) }); } });
    p.stderr.on('data', d => (out += d)); p.on('error', reject);
  });
}
// Tunel sorğusu: başqa Host və yönləndirmə başlığı
const HOST = 'ofis.example', ORIGIN = 'https://ofis.example';
const far = (base, method, p, { cookie, data, origin = ORIGIN, ip = '203.0.113.9', headers = {} } = {}) => new Promise((res, rej) => {
  const u = new URL(base + p), body = data === undefined ? '' : JSON.stringify(data);
  const h = { host: HOST, 'x-forwarded-for': ip, 'x-forwarded-proto': 'https', ...(method !== 'GET' && origin ? { origin } : {}), ...(cookie ? { cookie } : {}),
    ...(body ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } : {}), ...headers };
  const r = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: h },
    x => { let b = ''; x.on('data', d => (b += d)); x.on('end', () => res({ status: x.statusCode, body: b, headers: x.headers })); });
  r.on('error', rej); r.end(body);
});
const PW = 'cox-uzun-ofis-sifresi';

test('telefondan idarə ilkin bağlıdır; qısa şifrə ilə də açılmır', async () => {
  for (const extra of [{}, { REMOTE_CONTROL: '1', OFFICE_PASSWORD: 'qisa' }, { OFFICE_PASSWORD: PW }]) {
    const dir = await mkdtemp(path.join(tmpdir(), 'ofis-tel-')); const s = await startServer(dir, extra);
    try {
      assert.equal((await far(s.base, 'GET', '/')).status, 403, JSON.stringify(extra));
      assert.equal((await far(s.base, 'POST', '/api/login', { data: { password: extra.OFFICE_PASSWORD || PW } })).status, 403);
      assert.equal((await far(s.base, 'GET', '/api/staff')).status, 403);
    } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
  }
});

test('telefondan idarə: giriş, kuki, icazəli əməllər, ayarlar bağlı, çıxış', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-tel-')); const s = await startServer(dir, { REMOTE_CONTROL: '1', OFFICE_PASSWORD: PW, SOCIAL_PASSWORD: 'sosial-sifre' });
  try {
    // girişsiz: səhifə girişə yönlənir, API 401
    const home = await far(s.base, 'GET', '/'); assert.equal(home.status, 302); assert.equal(home.headers.location, '/giris.html');
    assert.equal((await far(s.base, 'GET', '/giris.html')).status, 200);
    assert.equal((await far(s.base, 'GET', '/api/staff')).status, 401);
    assert.equal((await far(s.base, 'POST', '/api/task', { data: { agentId: 'copy', text: 'Sınaq' } })).status, 401);
    // Ulduzgram köhnə qayda ilə (ayrı şifrə) işləyir, amma ofisi açmır
    const basic = 'Basic ' + Buffer.from('rehber:sosial-sifre').toString('base64');
    assert.equal((await far(s.base, 'GET', '/api/social/feed', { headers: { authorization: basic } })).status, 200);
    assert.notEqual((await far(s.base, 'GET', '/api/staff', { headers: { authorization: basic } })).status, 200, 'sosial şifrə ofisi açmır');
    // səhv şifrə, başqa saytdan giriş
    assert.equal((await far(s.base, 'POST', '/api/login', { data: { password: 'sosial-sifre' } })).status, 401);
    assert.equal((await far(s.base, 'POST', '/api/login', { data: { password: PW }, origin: 'https://pis-sayt.example' })).status, 403);
    // düzgün giriş
    const ok = await far(s.base, 'POST', '/api/login', { data: { password: PW } });
    assert.equal(ok.status, 200, ok.body);
    const set = ok.headers['set-cookie'][0];
    assert.match(set, /HttpOnly/); assert.match(set, /SameSite=Strict/); assert.match(set, /Secure/);
    const cookie = set.split(';')[0], token = cookie.split('=')[1];
    assert.ok(!(await readFile(path.join(dir, 'sessiyalar.json'), 'utf8')).includes(token), 'diskdə yalnız heş');
    // oxumaq və icazəli əməllər
    assert.equal((await far(s.base, 'GET', '/', { cookie })).status, 200);
    assert.equal(JSON.parse((await far(s.base, 'GET', '/api/health', { cookie })).body).remote, true);
    assert.equal((await far(s.base, 'GET', '/api/staff', { cookie })).status, 200);
    assert.equal((await far(s.base, 'POST', '/api/staff/hire', { cookie, data: { id: 'analyst' } })).status, 200);
    assert.equal((await far(s.base, 'POST', '/api/task', { cookie, data: { agentId: 'analyst', text: 'Qısa hesabat' } })).status, 200);
    // kuki ilə də: başqa saytdan və Origin-siz yazmaq olmaz
    assert.equal((await far(s.base, 'POST', '/api/staff/fire', { cookie, data: { id: 'analyst' }, origin: 'https://pis-sayt.example' })).status, 403);
    assert.equal((await far(s.base, 'POST', '/api/staff/fire', { cookie, data: { id: 'analyst' }, origin: '' })).status, 403);
    // yalnız ofisin kompüterindən
    assert.equal((await far(s.base, 'GET', '/setup.html', { cookie })).status, 403);
    assert.equal((await far(s.base, 'POST', '/api/setup', { cookie, data: { done: true, company: 'Oğru' } })).status, 403);
    assert.equal((await far(s.base, 'POST', '/api/setup/connect', { cookie, data: { provider: 'claude', action: 'install' } })).status, 403);
    assert.equal((await far(s.base, 'DELETE', '/api/setup/logo', { cookie })).status, 403);
    assert.equal((await far(s.base, 'POST', '/api/drive/export', { cookie, data: { file: 'x.md', as: 'doc' } })).status, 403);
    assert.equal(JSON.parse((await far(s.base, 'GET', '/api/setup', { cookie })).body).company, 'Ulduz Marketinq', 'ad dəyişməyib');
    // çıxış
    assert.equal((await far(s.base, 'POST', '/api/logout', { cookie })).status, 200);
    assert.equal((await far(s.base, 'GET', '/api/staff', { cookie })).status, 401);
    // çox səhv cəhd: gözləmə
    for (let i = 0; i < 5; i++) await far(s.base, 'POST', '/api/login', { data: { password: 'səhv' }, ip: '198.51.100.4' });
    assert.equal((await far(s.base, 'POST', '/api/login', { data: { password: PW }, ip: '198.51.100.4' })).status, 429);
    // bu kompüterdən hər şey əvvəlki kimi
    assert.equal((await fetch(s.base + '/api/staff')).status, 200);
    assert.equal(await fetch(s.base + '/api/health').then(r => r.json()).then(h => h.remote), false);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});
