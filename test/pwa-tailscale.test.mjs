// Proqram kimi işləmə: manifest, service worker, oflayn səhifə; Tailscale ilə sabit ünvan (saxta proqram); masaüstü pəncərəsi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTailscale } from '../tailscale.mjs';
import { appWindowCommand } from '../launch.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function startServer(dir, extra = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, MOCK: '1', PORT: '0', OUT_DIR: dir, MEMORY_DIR: path.join(dir, 'yaddas'), PC_DIR: path.join(dir, 'pc'), MEMORY_RUFLO: '0', SOCIAL: '0', INITIATIVE: '0', TALKS: '0', STUDY: '0', UPDATE_CHECK: '0', BIRJA_URL: 'off', ...extra } });
    let out = ''; const t = setTimeout(() => { p.kill(); reject(new Error('server başlamadı: ' + out)); }, 20000);
    p.stdout.on('data', d => { out += d; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); resolve({ base: `http://127.0.0.1:${m[1]}`, stop: () => new Promise(r => { if (p.exitCode !== null || p.signalCode) return r(); p.once('close', r); p.kill('SIGKILL'); }) }); } });
    p.stderr.on('data', d => (out += d)); p.on('error', reject);
  });
}
const far = (base, p) => fetch(base + p, { headers: { host: 'ofis.tailnet.ts.net', 'x-forwarded-for': '100.64.0.2' }, redirect: 'manual' });

test('PWA: manifest tam (id, ikonlar any + maskable), service worker və oflayn səhifə telefondan girişsiz açılır', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-pwa-')); const s = await startServer(dir);
  try {
    const m = await (await fetch(s.base + '/manifest.webmanifest')).json();
    assert.equal(m.id, '/'); assert.equal(m.display, 'standalone'); assert.equal(m.start_url, '/');
    for (const size of ['192x192', '512x512']) for (const purpose of ['any', 'maskable']) assert.ok(m.icons.some(i => i.sizes === size && i.purpose === purpose), `${size} ${purpose}`);
    for (const i of m.icons) assert.equal((await fetch(s.base + i.src)).status, 200, i.src);
    const sw = await fetch(s.base + '/sw.js');
    assert.equal(sw.status, 200); assert.match(sw.headers.get('content-type'), /javascript/); assert.equal(sw.headers.get('service-worker-allowed'), '/');
    assert.match(await sw.text(), /\/api\//, 'API keşlənmir');
    // telefondan (girişsiz) ikon, manifest, service worker və oflayn səhifə çatmalıdır, yoxsa ikon gəlmir
    await fetch(s.base + '/api/setup/remote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'social-password' }) });
    for (const p of ['/manifest.webmanifest', '/sw.js', '/offline.html', '/js/pwa.js', '/icons/icon-192.png', '/icons/maskable-192.png', '/icons/apple-180.png']) assert.equal((await far(s.base, p)).status, 200, p);
    assert.notEqual((await far(s.base, '/api/staff')).status, 200, 'ofis girişsiz açılmır');
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('Tailscale: quraşdırılmayıb, giriş yoxdur, HTTPS təsdiqi lazımdır, açılır və bağlanır (saxta proqram)', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-ts-')); const state = path.join(dir, 'state');
  const fake = path.join(dir, 'tailscale');
  await writeFile(fake, `#!/bin/sh
S="${state}"
case "$1 $2" in
  "status --json") if [ -f "$S.out" ]; then echo '{"BackendState":"NeedsLogin"}'; else echo '{"BackendState":"Running","Self":{"DNSName":"ofis-mac.tailnet.ts.net."}}'; fi ;;
  "serve status") if [ -f "$S.on" ]; then echo '{"Web":{"ofis-mac.tailnet.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:5180"}}}}}'; else echo '{}'; fi ;;
  "serve --bg") if [ -f "$S.https" ]; then touch "$S.on"; echo "Available within your tailnet"; else echo "Serve is not enabled on your tailnet. To enable, visit: https://login.tailscale.com/f/serve?node=abc"; exit 1; fi ;;
  "serve --https=443") rm -f "$S.on" ;;
esac
`); await chmod(fake, 0o755);
  try {
    const none = createTailscale({ port: 5180, bin: path.join(dir, 'yoxdur') });
    assert.equal((await none.status()).installed, false);
    await assert.rejects(none.start(), { code: 424 });
    await writeFile(state + '.out', '');
    const ts = createTailscale({ port: 5180, bin: fake });
    let v = await ts.status(); assert.equal(v.installed, true); assert.equal(v.loggedIn, false);
    await assert.rejects(ts.start(), /daxil olun/);
    await rm(state + '.out');
    v = await ts.status(); assert.equal(v.loggedIn, true); assert.equal(v.serving, false);
    await assert.rejects(ts.start(), e => e.code === 409 && /login\.tailscale\.com/.test(e.enableUrl));
    assert.match(ts.view().enableUrl, /login\.tailscale\.com/);
    await writeFile(state + '.https', '');
    v = await ts.start(); assert.equal(v.serving, true); assert.equal(v.url, 'https://ofis-mac.tailnet.ts.net'); assert.equal(ts.view().enableUrl, null);
    v = await ts.stop(); assert.equal(v.serving, false);
    // başqa porta yönləndirmə bizimki sayılmır
    assert.equal(createTailscale({ port: 5999, bin: fake }).view().serving, false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('server: Tailscale şifrəsiz açılmır; ofisdən idarə olunur; telefondan idarə olunmur', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-ts-')); const s = await startServer(dir, { TAILSCALE_BIN: path.join(dir, 'yoxdur') });
  const local = data => fetch(s.base + '/api/setup/remote', data ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) } : {}).then(async r => ({ status: r.status, body: await r.json() }));
  try {
    const v = await local(); assert.equal(v.body.tailscale.installed, false); assert.match(v.body.tailscale.download, /tailscale\.com\/download/);
    assert.equal((await local({ action: 'tailscale-start' })).status, 409, 'əvvəl şifrə');
    await local({ action: 'social-password' });
    const r = await local({ action: 'tailscale-start' }); assert.equal(r.status, 424); assert.match(r.body.error, /quraşdırılmayıb/);
    assert.equal((await far(s.base, '/api/setup/remote')).status !== 200, true);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('masaüstü ikonu: Chrome/Edge varsa ayrıca proqram pəncərəsi, yoxsa adi brauzer', () => {
  const mac = appWindowCommand('http://localhost:5180/', { platform: 'darwin', exists: p => p === '/Applications/Microsoft Edge.app' });
  assert.deepEqual(mac, ['open', ['-na', '/Applications/Microsoft Edge.app', '--args', '--app=http://localhost:5180/', '--new-window']]);
  assert.deepEqual(appWindowCommand('http://localhost:5180/', { platform: 'darwin', exists: () => false }), ['open', ['http://localhost:5180/']]);
  const lin = appWindowCommand('http://x/', { platform: 'linux', exists: p => p === '/usr/bin/chromium' });
  assert.deepEqual(lin, ['/usr/bin/chromium', ['--app=http://x/', '--new-window']]);
});
