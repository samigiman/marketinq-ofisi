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
    p.stdout.on('data', d => { out += d; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); resolve({ base: `http://127.0.0.1:${m[1]}`, stop: () => new Promise(r => { if (p.exitCode !== null || p.signalCode) return r(); p.once('close', r); p.kill('SIGKILL'); }) }); } });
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
const firstRemoteEvent = (base, cookie) => new Promise((resolve, reject) => {
  const url = new URL('/api/events', base);
  const r = http.get({ host: url.hostname, port: url.port, path: url.pathname, headers: { host: HOST, 'x-forwarded-proto': 'https', cookie } }, response => {
    if (response.statusCode !== 200) {
      response.resume();
      reject(new Error(`SSE status ${response.statusCode}`));
      return;
    }
    let received = '';
    response.setEncoding('utf8');
    response.on('data', chunk => {
      received += chunk;
      const end = received.indexOf('\n\n');
      if (end < 0) return;
      try { resolve(JSON.parse(received.slice(6, end))); }
      catch (error) { reject(error); }
      response.destroy();
    });
  });
  r.setTimeout(3000, () => r.destroy(new Error('SSE cavabı gözlənirdi')));
  r.on('error', reject);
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

test('ofisdən yaradılan şifrələr: bir dəfə göstərilir, diskdə yalnız heş; Ulduzgram və idarə ayrı-ayrı açılır və bağlanır', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-tel-')); const s = await startServer(dir);
  const local = (u, data) => fetch(s.base + u, data === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }).then(async r => ({ status: r.status, body: await r.json() }));
  try {
    { const { tailscale: ts, ...rest } = (await local('/api/setup/remote')).body;
      assert.deepEqual(rest, { social: false, office: false, legacyOffice: false, accounts: [], env: { social: false, office: false }, tunnel: { running: false, url: null, error: null } });
      assert.equal(typeof ts.installed, 'boolean'); }
    assert.equal((await far(s.base, 'GET', '/sosial.html')).status, 403, 'şifrəsiz bağlıdır');
    assert.equal((await local('/api/setup/remote', { action: 'tunnel-start' })).status, 409, 'şifrəsiz link açılmır');
    // Ulduzgram şifrəsi
    const a = await local('/api/setup/remote', { action: 'social-password' });
    assert.match(a.body.password, /^[a-z2-9]{5}(-[a-z2-9]{5}){3}$/); assert.equal(a.body.social, true); assert.equal(a.body.office, false);
    const disk = await readFile(path.join(dir, 'uzaq.json'), 'utf8');
    assert.ok(!disk.includes(a.body.password)); assert.match(disk, /"hash":"[a-f0-9]{64}"/);
    assert.ok(!JSON.stringify((await local('/api/setup/remote')).body).includes(a.body.password), 'sonra bir daha görünmür');
    const basic = pw => ({ headers: { authorization: 'Basic ' + Buffer.from('rehber:' + pw).toString('base64') } });
    assert.equal((await far(s.base, 'GET', '/api/social/feed', basic(a.body.password))).status, 200);
    assert.equal((await far(s.base, 'GET', '/api/social/feed', basic('səhv-şifrə'))).status, 401);
    assert.notEqual((await far(s.base, 'GET', '/api/staff', basic(a.body.password))).status, 200, 'Ulduzgram şifrəsi ofisi açmır');
    assert.equal((await far(s.base, 'GET', '/')).status, 401, 'idarə hələ bağlıdır');
    // yeni şifrə köhnəni ləğv edir
    const a2 = await local('/api/setup/remote', { action: 'social-password' });
    assert.equal((await far(s.base, 'GET', '/api/social/feed', basic(a.body.password))).status, 401);
    assert.equal((await far(s.base, 'GET', '/api/social/feed', basic(a2.body.password))).status, 200);
    // idarə şifrəsi
    const o = await local('/api/setup/remote', { action: 'office-password' });
    assert.equal(o.body.office, true); assert.notEqual(o.body.password, a2.body.password);
    assert.equal((await far(s.base, 'GET', '/')).headers.location, '/giris.html');
    assert.equal((await far(s.base, 'POST', '/api/login', { data: { password: a2.body.password } })).status, 401);
    const login = await far(s.base, 'POST', '/api/login', { data: { password: o.body.password } });
    assert.equal(login.status, 200); const cookie = login.headers['set-cookie'][0].split(';')[0];
    assert.equal((await far(s.base, 'GET', '/api/staff', { cookie })).status, 200);
    // uzaqdan şifrə yaratmaq və görmək olmaz
    assert.equal((await far(s.base, 'POST', '/api/setup/remote', { cookie, data: { action: 'office-password' } })).status, 403);
    assert.equal((await far(s.base, 'GET', '/api/setup/remote', { cookie })).status, 403);
    // söndürəndə açıq sessiyalar da bağlanır
    assert.equal((await local('/api/setup/remote', { action: 'clear-office' })).body.office, false);
    assert.notEqual((await far(s.base, 'GET', '/api/staff', { cookie })).status, 200);
    assert.equal((await local('/api/setup/remote', { action: 'clear-social' })).body.social, false);
    assert.equal((await far(s.base, 'GET', '/api/social/feed', basic(a2.body.password))).status, 403);
    assert.equal((await local('/api/setup/remote', { action: 'bilmirəm' })).status, 400);
    // yenidən başlayanda şifrə qalır
    const b = await local('/api/setup/remote', { action: 'social-password' });
    await s.stop(); const s2 = await startServer(dir);
    try { assert.equal((await far(s2.base, 'GET', '/api/social/feed', basic(b.body.password))).status, 200); } finally { await s2.stop(); }
  } finally { await s.stop().catch(() => {}); await rm(dir, { recursive: true, force: true }); }
});

test('fərdi hesablar: baxış yalnız kampaniya və KPI, redaktə adı jurnalda və sessiya ləğvi', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-tel-'));
  let s = await startServer(dir);
  const config = '/api/setup/remote';
  const local = async (url, data) => {
    const response = await fetch(s.base + url, data === undefined ? {} : {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  };
  const login = (username, password) => far(s.base, 'POST', '/api/login', { data: { username, password } });
  const cookieOf = response => response.headers['set-cookie'][0].split(';')[0];
  try {
    const viewer = await local(config, { action: 'account-create', username: 'Müşahidəçi', role: 'viewer' });
    assert.equal(viewer.status, 400);
    const created = await local(config, { action: 'account-create', username: 'watcher', role: 'viewer' });
    assert.equal(created.status, 200);
    assert.deepEqual(created.body.account, { username: 'watcher', role: 'viewer' });
    assert.equal(created.body.legacyOffice, false);
    assert.equal((await local(config, { action: 'account-create', username: 'WATCHER', role: 'editor' })).status, 409);
    assert.equal((await local(config, { action: 'account-create', username: 'manager', role: 'owner' })).status, 400);
    const editor = await local(config, { action: 'account-create', username: 'manager', role: 'editor' });
    assert.equal(editor.status, 200);
    const listed = await local(config);
    assert.deepEqual(listed.body.accounts, [{ username: 'watcher', role: 'viewer' }, { username: 'manager', role: 'editor' }]);
    assert.ok(!JSON.stringify(listed.body).includes(created.body.password));
    assert.ok(!(await readFile(path.join(dir, 'uzaq.json'), 'utf8')).includes(editor.body.password));

    const watchLogin = await login('watcher', created.body.password);
    assert.equal(JSON.parse(watchLogin.body).role, 'viewer');
    const watchCookie = cookieOf(watchLogin);
    const manageLogin = await login('manager', editor.body.password);
    assert.equal(JSON.parse(manageLogin.body).role, 'editor');
    const editorCookie = cookieOf(manageLogin);
    assert.equal((await far(s.base, 'GET', '/', { cookie: watchCookie })).headers.location, '/operations.html');
    assert.equal((await far(s.base, 'GET', '/operations.html', { cookie: watchCookie })).status, 200);
    assert.equal((await far(s.base, 'GET', '/api/campaigns', { cookie: watchCookie })).status, 200);
    assert.equal((await far(s.base, 'GET', '/api/kpi', { cookie: watchCookie })).status, 200);
    assert.equal((await far(s.base, 'GET', '/api/campaign/asset', { cookie: watchCookie })).status, 404);
    const summary = JSON.parse((await far(s.base, 'GET', '/api/setup', { cookie: watchCookie })).body);
    assert.deepEqual(Object.keys(summary).sort(), ['company', 'lang', 'team']);
    const health = JSON.parse((await far(s.base, 'GET', '/api/health', { cookie: watchCookie })).body);
    assert.equal(health.role, 'viewer');
    assert.equal(health.pcRoot, undefined);
    assert.deepEqual(await firstRemoteEvent(s.base, watchCookie), { type: 'hello', mode: 'mock' });
    for (const route of ['/api/tasks', '/api/outputs', '/api/output?f=tapsiriqlar/first.md', '/api/memory', '/api/setup/remote', '/api/access/audit']) {
      assert.equal((await far(s.base, 'GET', route, { cookie: watchCookie })).status, 403, route);
    }
    assert.equal((await far(s.base, 'POST', '/api/task', { cookie: watchCookie, data: { agentId: 'copy', text: 'İcazəsiz' } })).status, 403);
    assert.equal((await far(s.base, 'POST', '/api/task', { cookie: editorCookie, data: { agentId: 'copy', text: 'Redaktor tapşırığı' } })).status, 200);
    assert.equal((await far(s.base, 'GET', '/api/access/audit', { cookie: editorCookie })).status, 403);
    const audit = (await local('/api/access/audit')).body.entries;
    assert.ok(audit.some(entry => entry.username === 'manager' && entry.route === '/api/task' && entry.status === 200));
    assert.ok(audit.some(entry => entry.username === 'watcher' && entry.route === '/api/task' && entry.status === 403));
    assert.ok(!JSON.stringify(audit).includes('Redaktor tapşırığı'));

    await s.stop();
    s = await startServer(dir);
    assert.equal((await far(s.base, 'GET', '/api/kpi', { cookie: watchCookie })).status, 200);
    const rotated = await local(config, { action: 'account-reset', username: 'manager' });
    assert.equal(rotated.status, 200);
    assert.notEqual(rotated.body.password, editor.body.password);
    assert.equal((await far(s.base, 'GET', '/api/staff', { cookie: editorCookie })).status, 401);
    assert.equal((await far(s.base, 'GET', '/api/kpi', { cookie: watchCookie })).status, 200);
    assert.equal((await local(config, { action: 'account-revoke', username: 'watcher' })).status, 200);
    assert.equal((await far(s.base, 'GET', '/api/kpi', { cookie: watchCookie })).status, 401);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('müvəqqəti link: cloudflared yoxdursa aydın xəta; saxta cloudflared ilə ünvan oxunur və dayandırılır', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-tel-'));
  const fake = path.join(dir, 'cloudflared'); const { writeFile, chmod } = await import('node:fs/promises');
  await writeFile(fake, '#!/bin/sh\necho "INF Starting tunnel" >&2\nsleep 0.3\necho "INF |  https://sakit-ofis-sinaq.trycloudflare.com  |" >&2\nexec sleep 60\n'); await chmod(fake, 0o755);
  const run = async (extra, fn) => { const s = await startServer(dir, extra); const local = data => fetch(s.base + '/api/setup/remote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }).then(async r => ({ status: r.status, body: await r.json() })); try { await fn(local); } finally { await s.stop(); } };
  try {
    await run({ CLOUDFLARED: path.join(dir, 'yoxdur') }, async local => {
      await local({ action: 'social-password' });
      const r = await local({ action: 'tunnel-start' }); assert.equal(r.status, 424); assert.match(r.body.error, /cloudflared quraşdırılmayıb/); assert.equal(r.body.tunnel.running, false);
    });
    await run({ CLOUDFLARED: fake }, async local => {
      const r = await local({ action: 'tunnel-start' });
      assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.tunnel.url, 'https://sakit-ofis-sinaq.trycloudflare.com');
      assert.equal((await local({ action: 'tunnel-stop' })).body.tunnel.running, false);
      await local({ action: 'tunnel-start' });
      assert.equal((await local({ action: 'clear-social' })).body.tunnel.running, false, 'son şifrə silinəndə link bağlanır');
    });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('mesaj kanallarının ayarları yerli qalır və yalnız dəqiq webhook yolu imza istəyir', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-tel-mesaj-'));
  const s = await startServer(dir, { REMOTE_CONTROL: '0', SOCIAL_PASSWORD: '' });
  try {
    const info = await fetch(s.base + '/api/messaging');
    assert.equal(info.status, 200);
    assert.equal(info.headers.get('cache-control'), 'no-store');
    assert.equal((await info.json()).channels.whatsapp.enabled, false);
    const sample = '123456789:abcdefghijklmnopqrstuvwxyzABCD';
    const saved = await fetch(s.base + '/api/messaging', { method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'telegram', token: sample, enabled: true }) });
    assert.equal(saved.status, 200);
    const state = await saved.text();
    assert.match(state, /"configured":true/);
    assert.ok(!state.includes(sample));
    assert.equal((await far(s.base, 'GET', '/api/messaging')).status, 403);
    assert.equal((await far(s.base, 'POST', '/api/messaging', { data: { provider: 'telegram', action: 'send', text: 'Salam' } })).status, 403);
    const webhook = await far(s.base, 'POST', '/api/messaging/whatsapp/webhook', { data: {} });
    assert.equal(webhook.status, 403);
    assert.match(webhook.body, /Webhook imzası/);
    assert.equal((await far(s.base, 'GET', '/api/messaging/whatsapp/webhook')).status, 404);
    assert.equal((await far(s.base, 'GET', '/api/messaging/whatsapp/webhook/suffix')).status, 403);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});
