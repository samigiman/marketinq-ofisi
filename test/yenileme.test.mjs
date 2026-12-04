// Yeniləmə: yerli git anbarları ilə (şəbəkə yoxdur). Yoxlama, irəli çəkmə, asılılıq, geri qaytarma, toxunulmayan hallar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm, chmod, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createUpdater, REASONS } from '../update.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const G = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=Sınaq', '-c', 'user.email=sinaq@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...a], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
async function world() {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-yen-'));
  const origin = path.join(dir, 'origin.git'), dev = path.join(dir, 'dev'), office = path.join(dir, 'office');
  await mkdir(origin); G(origin, 'init', '--bare', '--initial-branch=main');
  G(dir, 'clone', '-q', origin, 'dev');
  await writeFile(path.join(dev, 'a.txt'), 'bir\n'); await writeFile(path.join(dev, 'package.json'), '{"name":"x","version":"1.0.0"}\n');
  G(dev, 'add', '-A'); G(dev, 'commit', '-qm', 'İlk versiya'); G(dev, 'push', '-q', 'origin', 'HEAD:main');
  G(dir, 'clone', '-q', origin, 'office');
  // saxta npm: çağırışı qeyd edir; NPM_FAIL faylı varsa uğursuz olur
  const npm = path.join(dir, 'npm-saxta');
  await writeFile(npm, '#!/bin/sh\necho "$@" >> "$(dirname "$0")/npm.log"\n[ -f "$(dirname "$0")/NPM_FAIL" ] && { echo "npm ERR! sınaq" >&2; exit 1; }\nexit 0\n'); await chmod(npm, 0o755);
  const push = async (file, text, msg) => { await writeFile(path.join(dev, file), text); G(dev, 'add', '-A'); G(dev, 'commit', '-qm', msg); G(dev, 'push', '-q', 'origin', 'HEAD:main'); };
  return { dir, dev, office, npm, push, up: createUpdater({ root: office, npm }), done: () => rm(dir, { recursive: true, force: true }) };
}

test('yeniləmə: yoxdursa sakit, varsa siyahı ilə görünür və irəli çəkilir; asılılıq dəyişməyibsə npm işləmir', async () => {
  const w = await world();
  try {
    let s = await w.up.check();
    assert.equal(s.supported, true); assert.equal(s.behind, 0); assert.equal(s.canUpdate, false); assert.match(s.current.sha, /^[a-f0-9]{7,}$/);
    assert.deepEqual(await w.up.apply(), { updated: false, current: s.current });
    await w.push('a.txt', 'iki\n', 'Müsahibə əlavə olundu'); await w.push('b.txt', 'yeni\n', 'Kamera düzəldildi');
    s = await w.up.check();
    assert.equal(s.behind, 2); assert.equal(s.canUpdate, true); assert.deepEqual(s.notes, ['Kamera düzəldildi', 'Müsahibə əlavə olundu']);
    assert.equal(await readFile(path.join(w.office, 'a.txt'), 'utf8'), 'bir\n', 'yoxlama faylları dəyişmir');
    const r = await w.up.apply();
    assert.equal(r.updated, true); assert.equal(r.deps, false); assert.notEqual(r.to.sha, r.from.sha);
    assert.equal(await readFile(path.join(w.office, 'a.txt'), 'utf8'), 'iki\n'); assert.ok(existsSync(path.join(w.office, 'b.txt')));
    assert.ok(!existsSync(path.join(w.dir, 'npm.log')));
    assert.equal(w.up.view().behind, 0);
  } finally { await w.done(); }
});

test('yeniləmə: asılılıq dəyişəndə npm ci; npm alınmasa kod əvvəlki versiyaya qayıdır', async () => {
  const w = await world();
  try {
    await w.push('package.json', '{"name":"x","version":"1.1.0"}\n', 'Asılılıq yeniləndi');
    const r = await w.up.apply();
    assert.equal(r.deps, true); assert.match(await readFile(path.join(w.dir, 'npm.log'), 'utf8'), /^ci /);
    const before = G(w.office, 'rev-parse', 'HEAD');
    await w.push('package.json', '{"name":"x","version":"1.2.0"}\n', 'Daha bir asılılıq');
    await writeFile(path.join(w.dir, 'NPM_FAIL'), '1');
    await assert.rejects(w.up.apply(), /əvvəlki versiya saxlanıldı/);
    assert.equal(G(w.office, 'rev-parse', 'HEAD'), before); assert.match(await readFile(path.join(w.office, 'package.json'), 'utf8'), /1\.1\.0/);
  } finally { await w.done(); }
});

test('yeniləmə toxunmur: yerli dəyişiklik, mənbədə olmayan commit, mənbəsiz budaq, git olmayan qovluq', async () => {
  const w = await world();
  try {
    await w.push('a.txt', 'iki\n', 'Yenilik');
    await writeFile(path.join(w.office, 'a.txt'), 'mənim dəyişikliyim\n');
    let s = await w.up.check();
    assert.equal(s.behind, 1); assert.equal(s.canUpdate, false); assert.equal(s.reason, 'dirty'); assert.equal(w.up.view().message, REASONS.dirty);
    await assert.rejects(w.up.apply(), /yerli dəyişikliklər/);
    assert.equal(await readFile(path.join(w.office, 'a.txt'), 'utf8'), 'mənim dəyişikliyim\n', 'yerli iş itmir');
    // izlənməyən fayl (istifadəçinin məlumatı kimi) mane olmur
    G(w.office, 'checkout', '-q', '--', 'a.txt'); await writeFile(path.join(w.office, 'menim-qeydim.txt'), 'x');
    assert.equal((await w.up.check()).canUpdate, true);
    // mənbədə olmayan commit
    await writeFile(path.join(w.office, 'c.txt'), 'c'); G(w.office, 'add', 'c.txt'); G(w.office, 'commit', '-qm', 'yerli');
    s = await w.up.check(); assert.equal(s.reason, 'ahead'); assert.equal(s.canUpdate, false);
    // mənbəsiz budaq
    G(w.office, 'checkout', '-q', '-b', 'sınaq-budağı');
    s = await w.up.check(); assert.equal(s.supported, false); assert.equal(s.reason, 'noupstream');
    // git olmayan qovluq
    const plain = path.join(w.dir, 'zip'); await mkdir(plain);
    const u = createUpdater({ root: plain }); s = await u.check();
    assert.equal(s.supported, false); assert.equal(s.reason, 'nogit'); await assert.rejects(u.apply(), /git ilə yüklənməyib/);
  } finally { await w.done(); }
});

test('nəzarətçi (start.mjs): server 75 kodu ilə çıxanda yenidən başladır, başqa kodda dayanır; --open təkrarlanmır', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-yen-'));
  try {
    // start.mjs öz qovluğundakı server.mjs-i işlədir: saxta server ilə ayrı qovluqda sınayırıq
    await writeFile(path.join(dir, 'start.mjs'), await readFile(path.join(ROOT, 'start.mjs'), 'utf8'));
    await writeFile(path.join(dir, 'server.mjs'), `import { appendFileSync, readFileSync } from 'node:fs';
const log = new URL('./runs.log', import.meta.url);
appendFileSync(log, JSON.stringify({ args: process.argv.slice(2), sup: process.env.OFIS_SUPERVISED }) + '\\n');
const n = readFileSync(log, 'utf8').trim().split('\\n').length;
process.exit(n < 3 ? 75 : 3);`);
    const code = await new Promise(r => spawn(process.execPath, [path.join(dir, 'start.mjs'), '--open'], { stdio: 'ignore' }).on('exit', r));
    const runs = (await readFile(path.join(dir, 'runs.log'), 'utf8')).trim().split('\n').map(l => JSON.parse(l));
    assert.equal(runs.length, 3); assert.equal(code, 3);
    assert.deepEqual(runs.map(r => r.args), [['--open'], [], []]); assert.ok(runs.every(r => r.sup === '1'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('server: /api/update vəziyyəti qaytarır, avtomatik yoxlama söndürüləndə şəbəkəyə çıxmır', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-yen-'));
  const p = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, MOCK: '1', PORT: '0', OUT_DIR: dir, MEMORY_DIR: path.join(dir, 'yaddas'), PC_DIR: path.join(dir, 'pc'), MEMORY_RUFLO: '0', SOCIAL: '0', INITIATIVE: '0', TALKS: '0', UPDATE_CHECK: '0' } });
  try {
    const base = await new Promise((res, rej) => { let out = ''; const t = setTimeout(() => rej(new Error(out)), 15000); p.stdout.on('data', d => { out += d; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); res(`http://127.0.0.1:${m[1]}`); } }); });
    const u = await (await fetch(base + '/api/update')).json();
    assert.equal(u.auto, false); assert.equal(u.error, null, 'şəbəkəyə çıxmayıb'); assert.equal(u.supervised, false); assert.equal(u.behind, 0);
  } finally { await new Promise(r => { p.once('close', r); p.kill('SIGKILL'); }); await rm(dir, { recursive: true, force: true }); }
});

test('proqram ikonu: macOS paketi, giriş plist-i, Windows başladıcısı və .env oxunması', async () => {
  const { macApp, macLoginPlist, winVbs, pngToIco, appName } = await import('../install-app.mjs');
  const { readEnvFile } = await import('../launch.mjs');
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-app-'));
  try {
    const root = path.join(dir, "Mənim 'ofis' qovluğum"); await mkdir(path.join(root, 'outputs'), { recursive: true });
    assert.equal(appName(root), 'Marketinq Ofisi');
    await writeFile(path.join(root, 'outputs', 'ofis.json'), JSON.stringify({ company: 'My/Group: "A"' }));
    assert.equal(appName(root), 'My Group A ofisi', 'fayl adına yaramayan simvollar atılır');
    const { app } = macApp({ dir, name: 'My Group ofisi', root, node: '/usr/local/bin/node', pathEnv: "/opt/homebrew/bin:/usr/bin" });
    const plist = await readFile(path.join(app, 'Contents', 'Info.plist'), 'utf8');
    assert.match(plist, /<string>My Group ofisi<\/string>/); assert.match(plist, /CFBundleExecutable<\/key><string>launcher/);
    const launcher = path.join(app, 'Contents', 'MacOS', 'launcher'), sh = await readFile(launcher, 'utf8');
    assert.match(sh, /export PATH='\/opt\/homebrew\/bin:\/usr\/bin'/); assert.ok(sh.includes(`'\\''ofis'\\''`), 'tək dırnaq qaçırılıb');
    // başladıcı həqiqətən işləyir: saxta node yerinə sh ilə yoxlanır (cd + exec)
    execFileSync('sh', ['-n', launcher]);
    assert.match(macLoginPlist({ root, node: '/n', pathEnv: 'a&b' }), /--no-open/); assert.match(macLoginPlist({ root, node: '/n', pathEnv: 'a&b' }), /a&amp;b/);
    const vbs = winVbs({ root: 'C:\\Ofis "x"', node: 'C:\\node.exe', args: '--no-open' });
    assert.ok(vbs.includes('sh.CurrentDirectory = "C:\\Ofis ""x"""')); assert.match(vbs, /--no-open", 0, False/);
    const ico = pngToIco(Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]));
    assert.equal(ico.readUInt16LE(2), 1); assert.equal(ico.readUInt32LE(14), 7); assert.equal(ico.readUInt32LE(18), 22); assert.equal(ico.length, 29);
    await writeFile(path.join(dir, '.env'), '# şərh\nPORT=5999\nSOCIAL_PASSWORD="gizli söz"\nkicik=yox\n  MOCK = 1 \n');
    assert.deepEqual(readEnvFile(path.join(dir, '.env')), { PORT: '5999', SOCIAL_PASSWORD: 'gizli söz', MOCK: '1' });
    assert.deepEqual(readEnvFile(path.join(dir, 'yoxdur')), {});
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('arxa planda ofis: launch.mjs başladır, /api/quit söndürür; terminalda işləyən ofis söndürülmür', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-app-'));
  const env = { ...process.env, MOCK: '1', PORT: String(5600 + Math.floor(Math.random() * 300)), OUT_DIR: dir, MEMORY_DIR: path.join(dir, 'yaddas'), PC_DIR: path.join(dir, 'pc'), MEMORY_RUFLO: '0', SOCIAL: '0', INITIATIVE: '0', TALKS: '0', UPDATE_CHECK: '0', BIRJA_URL: 'off' };
  const base = `http://127.0.0.1:${env.PORT}`;
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'launch.mjs'), '--no-open'], { env, stdio: 'ignore', timeout: 60000 });
    const u = await (await fetch(base + '/api/update')).json();
    assert.equal(u.background, true); assert.equal(u.supervised, true);
    assert.ok(existsSync(path.join(dir, 'server.log')));
    // artıq işləyir: ikinci nüsxə açmır; macOS proqramı ünvanı bu sətirdən oxuyur
    assert.match(execFileSync(process.execPath, [path.join(ROOT, 'launch.mjs'), '--no-open', '--print-url'], { env, timeout: 20000 }).toString(), new RegExp(`^OFIS_URL=http://localhost:${env.PORT}/$`, 'm'));
    assert.equal((await fetch(base + '/api/quit', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://pis-sayt.example' }, body: '{}' })).status, 403);
    assert.match(execFileSync(process.execPath, [path.join(ROOT, 'launch.mjs'), '--stop'], { env, timeout: 20000 }).toString(), /söndürüldü/);
    await new Promise(r => setTimeout(r, 1500));
    await assert.rejects(fetch(base + '/api/health', { signal: AbortSignal.timeout(1500) }));
  } finally { await fetch(base + '/api/quit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => {}); await new Promise(r => setTimeout(r, 500)); await rm(dir, { recursive: true, force: true }); }
});

test('repoda node_modules izlənmir (nə qovluq, nə keçid): yeniləmə istifadəçinin kitabxanalarını əvəz etməsin', () => {
  let tracked = ''; try { tracked = execFileSync('git', ['ls-files', '--', 'node_modules'], { cwd: ROOT }).toString().trim(); } catch { return; /* git deyil */ }
  assert.equal(tracked, '');
  const ignored = execFileSync('git', ['check-ignore', 'node_modules'], { cwd: ROOT }).toString().trim();
  assert.equal(ignored, 'node_modules', 'keçid faylı da nəzərə alınmamalıdır');
});
