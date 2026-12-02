// Şəxsiləşdirmə: şirkət profili, görünüş və loqo, şöbə və yeni işçilər, bir düymə ilə qoşulma (saxta npm/claude),
// Drive-a göndərmə (demo), ofis daxili söhbət, reklam qaydası. Real model, real quraşdırma və real giriş çağırılmır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAKE_CLAUDE = `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), args = process.argv.slice(2), dir = __dirname;
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ cli: 'claude', args }) + '\\n');
if (args[0] === '--version') { console.log('9.9.9 (Claude Code)'); process.exit(0); }
if (args[0] === 'auth' && args[1] === 'status') { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
if (args[0] === 'auth' && args[1] === 'login') { console.log('Opening browser to sign in...'); console.log('If the browser did not open, visit: https://claude.ai/oauth/authorize?code=test123'); process.exit(0); }
const out = o => console.log(JSON.stringify(o));
const text = '[{"who":"A","text":"Salam, çay var?"},{"who":"B","text":"Var, gəl."},{"who":"A","text":"Gəlirəm."}]';
out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
out({ type: 'result', is_error: false, result: text, total_cost_usd: 0.001, usage: { input_tokens: 5, output_tokens: 5 }, num_turns: 1 });
`;
const FAKE_NPM = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
fs.appendFileSync(path.join(__dirname, 'calls.jsonl'), JSON.stringify({ cli: 'npm', args: process.argv.slice(2) }) + '\\n');
console.log('added 1 package'); process.exit(0);
`;

async function start({ live = false, env = {} } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-sex-'));
  const bin = path.join(dir, 'bin'); await mkdir(bin);
  for (const [n, src] of [['claude', FAKE_CLAUDE], ['npm', FAKE_NPM]]) { await writeFile(path.join(bin, n), src); await chmod(path.join(bin, n), 0o755); }
  const p = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, MOCK: live ? '' : '1', PORT: '0', PATH: bin + path.delimiter + process.env.PATH, OUT_DIR: path.join(dir, 'out'), MEMORY_DIR: path.join(dir, 'mem'),
      PC_DIR: path.join(dir, 'pc'), MEMORY_RUFLO: '0', SOCIAL: '0', INITIATIVE: '0', TALKS: '0', AI_PROVIDERS: 'claude', SKILLS_DIR: path.join(dir, 'skills'), ...env } });
  const base = await new Promise((resolve, reject) => {
    let out = ''; const t = setTimeout(() => { p.kill(); reject(new Error('server başlamadı: ' + out)); }, 20000);
    p.stdout.on('data', d => { out += d; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); resolve(`http://127.0.0.1:${m[1]}`); } });
    p.stderr.on('data', d => (out += d)); p.on('error', reject);
  });
  const calls = async () => (await readFile(path.join(bin, 'calls.jsonl'), 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).map(JSON.parse);
  const stop = async (keep = false) => { await new Promise(r => { p.once('close', r); p.kill('SIGKILL'); }); if (!keep) await rm(dir, { recursive: true, force: true }); };
  return { dir, base, calls, stop };
}
const post = (base, url, data, headers = { 'content-type': 'application/json' }) => fetch(base + url, { method: 'POST', headers, body: typeof data === 'string' || data instanceof Uint8Array ? data : JSON.stringify(data) });
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');

test('şəxsiləşdirmə: profil, görünüş, şöbə və yeni işçilər saxlanılır, işə götürülür, restartdan sonra qalır; səhv giriş 400', async () => {
  const s = await start();
  try {
    const v0 = await fetch(s.base + '/api/setup').then(r => r.json());
    assert.equal(v0.room, 4, '25 yer, 21 nəfər: 4 boş yer');
    assert.ok(v0.depts.some(d => d.id === 'content'));
    const bad = await post(s.base, '/api/setup', { look: { accent: 'red', wall: 'mərmər' }, extra: [{ name: '1', role: 'x' }], staff: { copy: { dept: 'yoxdur' } } });
    assert.equal(bad.status, 400);
    const f = (await bad.json()).fields;
    for (const k of ['look.accent', 'look.wall', 'extra.0.name', 'extra.0.role', 'staff.copy.dept']) assert.ok(f.includes(k), k);
    const r = await post(s.base, '/api/setup', { done: true, company: 'Myshops', profile: { kind: 'Onlayn mağaza', city: 'Gəncə', about: 'Elektronika satırıq.', story: 'Myshops 2021-də açılıb. İndi böyüyür.' },
      look: { accent: '#AA3300', wall: 'kerpic', floor: 'qoz' }, staff: { copy: { dept: 'lead' } },
      extra: [{ name: 'Fuad', role: 'Logistika meneceri', gender: 'm', dept: 'lead', skills: 'çatdırılma, anbar' }, { name: 'Səadət', role: 'Müştəri dəstəyi', gender: 'f', dept: 'content' }] });
    assert.equal(r.status, 200, await r.clone().text());
    const v = await r.json();
    assert.equal(v.profile.kind, 'Onlayn mağaza'); assert.equal(v.look.accent, '#aa3300'); assert.equal(v.room, 4);
    assert.deepEqual(v.extra.map(x => x.id), ['x1', 'x2']);
    const fuad = v.team.find(t => t.id === 'x1');
    assert.equal(fuad.name, 'Fuad'); assert.equal(fuad.extra, true); assert.equal(fuad.hired, false);
    assert.equal(v.team.find(t => t.id === 'copy').dept, 'lead');
    const st = await fetch(s.base + '/api/staff').then(r => r.json());
    assert.ok(st.candidates.includes('x1') && st.candidates.includes('x2'), 'yeni işçilər namizəddir');
    assert.equal((await post(s.base, '/api/staff/hire', { id: 'x1' })).status, 200);
    // beşinci yer yoxdur: 5 yeni işçi rədd
    const five = await post(s.base, '/api/setup', { extra: [1, 2, 3, 4, 5].map(i => ({ name: 'Ad' + 'abcde'[i - 1], role: 'Rol' })) });
    assert.equal(five.status, 400);
  } finally { await s.stop(true); }
  // restart: yeni işçi və işə götürülməsi qalır
  const s2 = await start({ env: { OUT_DIR: path.join(s.dir, 'out'), MEMORY_DIR: path.join(s.dir, 'mem'), PC_DIR: path.join(s.dir, 'pc') } });
  try {
    const st = await fetch(s2.base + '/api/staff').then(r => r.json());
    assert.ok(st.hired.includes('x1'), 'işə götürülmüş yeni işçi restartdan sonra qalır');
    // Fuad silinəndə işdən də çıxır, Səadətin id-si dəyişmir
    const v = await (await post(s2.base, '/api/setup', { done: true, extra: [{ id: 'x2', name: 'Səadət', role: 'Müştəri dəstəyi', gender: 'f' }] })).json();
    assert.deepEqual(v.extra.map(x => x.id), ['x2']);
    assert.ok(!(await fetch(s2.base + '/api/staff').then(r => r.json())).hired.includes('x1'));
  } finally { await s2.stop(); await rm(s.dir, { recursive: true, force: true }); }
});

test('loqo: yalnız həqiqi PNG/JPEG/WebP, ən çox 1 MB; silmək olur', async () => {
  const s = await start();
  try {
    assert.equal((await fetch(s.base + '/api/setup/logo')).status, 404);
    assert.equal((await post(s.base, '/api/setup/logo', PNG, { 'content-type': 'image/svg+xml' })).status, 415, 'SVG olmaz');
    assert.equal((await post(s.base, '/api/setup/logo', Buffer.from('<html>'), { 'content-type': 'image/png' })).status, 415, 'saxta PNG');
    assert.equal((await post(s.base, '/api/setup/logo', Buffer.alloc(1024 * 1024 + 10, 0x89), { 'content-type': 'image/png' })).status, 413);
    assert.equal((await post(s.base, '/api/setup/logo', PNG, { 'content-type': 'image/png' })).status, 200);
    const g = await fetch(s.base + '/api/setup/logo');
    assert.equal(g.status, 200); assert.equal(g.headers.get('content-type'), 'image/png');
    assert.equal((await fetch(s.base + '/api/setup').then(r => r.json())).hasLogo, true);
    assert.equal((await fetch(s.base + '/api/setup/logo', { method: 'DELETE' })).status, 200);
    assert.equal((await fetch(s.base + '/api/setup/logo')).status, 404);
  } finally { await s.stop(); }
});

test('bir düymə ilə qoşulma: quraşdırma npm ilə, giriş CLI ilə başlayır, link sehrbaza verilir; ikinci əməliyyat 409', async () => {
  const s = await start();
  try {
    let r = await post(s.base, '/api/setup/connect', { provider: 'codex', action: 'install' });
    assert.equal(r.status, 200);
    let v;
    for (let i = 0; i < 50; i++) { v = await fetch(s.base + '/api/setup/connect').then(r => r.json()); if (v.codex?.status !== 'running') break; await new Promise(x => setTimeout(x, 100)); }
    assert.equal(v.codex.status, 'done');
    const npm = (await s.calls()).find(c => c.cli === 'npm');
    assert.deepEqual(npm.args.slice(0, 3), ['install', '-g', '@openai/codex']);
    r = await post(s.base, '/api/setup/connect', { provider: 'claude', action: 'login' });
    for (let i = 0; i < 50; i++) { v = await fetch(s.base + '/api/setup/connect').then(r => r.json()); if (v.claude?.status !== 'running') break; await new Promise(x => setTimeout(x, 100)); }
    assert.equal(v.claude.status, 'done');
    assert.equal(v.claude.url, 'https://claude.ai/oauth/authorize?code=test123', 'brauzer açılmasa link göstərilir');
    assert.ok((await s.calls()).some(c => c.cli === 'claude' && c.args.join(' ') === 'auth login --claudeai'));
    assert.equal((await post(s.base, '/api/setup/connect', { provider: 'claude', action: 'rm -rf' })).status, 400);
    assert.equal((await post(s.base, '/api/setup/connect', { provider: 'evil', action: 'install' })).status, 400);
    // başqa saytdan olmaz
    assert.equal((await post(s.base, '/api/setup/connect', { provider: 'codex', action: 'install' }, { 'content-type': 'application/json', origin: 'https://pis-sayt.example' })).status, 403);
  } finally { await s.stop(); }
});

test('Drive-a göndərmə və söhbət (demo): cədvəlsiz nəticə Sheet olmur; söhbət jurnala və hər iki yaddaşa düşür', async () => {
  const s = await start();
  try {
    const { waitDone } = await (async () => ({ waitDone: async () => {
      const ac = new AbortController(); setTimeout(() => ac.abort(), 20000);
      const r = await fetch(s.base + '/api/events', { signal: ac.signal }), dec = new TextDecoder(); let buf = '';
      for await (const ch of r.body) { buf += dec.decode(ch, { stream: true }); if (/"type":"job","phase":"done"/.test(buf)) { ac.abort(); return; } }
    } }))();
    const done = waitDone().catch(() => {});
    await post(s.base, '/api/task', { agentId: 'copy', text: 'Sloqan' });
    await done; await new Promise(x => setTimeout(x, 200));
    const f = (await fetch(s.base + '/api/outputs').then(r => r.json())).find(o => /_copy_/.test(o.f)).f;
    assert.equal((await post(s.base, '/api/drive/export', { file: f, as: 'sheet' })).status, 422);
    const d = await (await post(s.base, '/api/drive/export', { file: f, as: 'doc' })).json();
    assert.equal(d.demo, true);
    assert.equal((await post(s.base, '/api/drive/export', { file: '../server.mjs', as: 'doc' })).status, 404);
    const t = await post(s.base, '/api/talk', {});
    assert.equal(t.status, 200);
    const ev = await t.json();
    assert.ok(ev.lines.length >= 2 && ev.a !== ev.b);
    assert.ok(ev.lines.every(l => [ev.a, ev.b].includes(l.who)));
    await new Promise(x => setTimeout(x, 200));
    assert.ok((await fetch(s.base + '/api/log?type=talk').then(r => r.json())).length === 1);
    for (const id of [ev.a, ev.b]) {
      const mem = await readFile(path.join(s.dir, 'mem', `${id}.jsonl`), 'utf8');
      assert.match(mem, /ofisdə danışdıq/);
    }
  } finally { await s.stop(); }
});

test('canlı: profil promptlara düşür, reklam qaydası var, söhbət modeldən gəlir və Ulduzgram kvotasından sayılır', async () => {
  const s = await start({ live: true });
  try {
    await post(s.base, '/api/setup', { done: true, company: 'Myshops', profile: { kind: 'Onlayn mağaza', about: 'Elektronika satırıq.' } });
    await (await post(s.base, '/api/chat', { agentId: 'copy', message: 'salam' })).text();
    const chat = (await s.calls()).filter(c => c.cli === 'claude' && c.args.includes('--system-prompt')).at(-1);
    const sys = chat.args[chat.args.indexOf('--system-prompt') + 1];
    assert.match(sys, /Myshops şirkətində/);
    assert.match(sys, /Reklam kabinetlərinə/);
    assert.ok(!/agentliyində/.test(sys));
    const t = await (await post(s.base, '/api/talk', {})).json();
    assert.deepEqual(t.lines.map(l => l.text), ['Salam, çay var?', 'Var, gəl.', 'Gəlirəm.']);
    await new Promise(x => setTimeout(x, 100));
    const c = await fetch(s.base + '/api/cost').then(r => r.json());
    assert.ok(c.today.bySource.social > 0, 'söhbət Ulduzgram kvotasından');
  } finally { await s.stop(); }
});

test('yeni işçinin kompüteri: ayarlardan sonra əlavə olunan işçi /api/pc-də tanınır və tapşırıq görür', async () => {
  const s = await start();
  try {
    await post(s.base, '/api/setup', { done: true, extra: [{ name: 'Fuad', role: 'Logistika meneceri', gender: 'm', dept: 'lead' }] });
    assert.equal((await fetch(s.base + '/api/pc?id=x1')).status, 200);
    await post(s.base, '/api/staff/hire', { id: 'x1' });
    assert.equal((await post(s.base, '/api/task', { agentId: 'x1', text: 'Çatdırılma planı' })).status, 200);
    let done;
    for (let k = 0; k < 100 && !done; k++) { done = (await fetch(s.base + '/api/log?type=job').then(r => r.json())).find(e => e.agentId === 'x1' && ['done', 'error'].includes(e.phase)); if (!done) await new Promise(x => setTimeout(x, 100)); }
    assert.equal(done.phase, 'done', done.error);
  } finally { await s.stop(); }
});

test('xarakter: görünüş və xasiyyət yalnız siyahıdan, persona yenilənir, sıfırlananda geri qayıdır', async () => {
  const N = await import('../public/naming.js'); const m = await import('../public/team.js');
  const ok = N.validateSetup({ look: { furniture: 'tund' }, staff: { copy: { look: { skin: N.APPEARANCE.skin[5], style: 'curly', acc: '', top: N.APPEARANCE.top[0] }, traits: ['zarafatcil', 'yaradici'] } },
    extra: [{ name: 'Fuad', role: 'Logist', traits: ['sakit'] }] }, m.TEAM, m.DEPTS);
  assert.equal(ok.ok, true, ok.errors.join());
  for (const bad of [{ staff: { copy: { look: { skin: 'red' } } } }, { staff: { copy: { traits: ['sakit', 'enerjili', 'analitik', 'sosial'] } } }, { staff: { copy: { traits: ['yoxdur'] } } }, { look: { furniture: 'qızıl' } }])
    assert.equal(N.validateSetup(bad, m.TEAM, m.DEPTS).ok, false, JSON.stringify(bad));
  const orig = m.TEAM.find(t => t.id === 'copy').look.style;
  N.applySetup(ok.config, m);
  const c = m.TEAM.find(t => t.id === 'copy');
  assert.equal(c.look.style, 'curly'); assert.equal(c.look.top, N.APPEARANCE.top[0]);
  assert.match(m.PERSONAS.copy.vibe, /zarafatcıl/); assert.match(m.PERSONAS.x1.voice, /yavaş/);
  N.applySetup({}, m);
  assert.equal(m.TEAM.find(t => t.id === 'copy').look.style, orig);
});

test('işçinin öz məlumatı: adı dəyişən işçi hazır hekayəni daşımır; şəhər, yaş və tərcümeyi-hal Rəhbərdən gəlir', async () => {
  const N = await import('../public/naming.js'); const m = await import('../public/team.js');
  const orig = { from: m.PERSONAS.designer.from, bio: m.PERSONAS.designer.bio, age: m.PERSONAS.designer.age };
  const v = N.validateSetup({ company: 'My Group', profile: { city: 'Gəncə' }, staff: {
    designer: { name: 'Rəşad', role: 'Baş dizayner', about: { city: 'Yevlax', age: 29, bio: 'Beş ildir brendlər üçün dizayn edir.' } },
    copy: { name: 'Səbuhi' }, // yalnız ad: uydurma hekayə yox, neytral
    smm: { about: { city: 'Şəki' } }, // ad dəyişməyib: yalnız şəhər dəyişir
  }, extra: [{ name: 'Fuad', role: 'Logist', city: 'Lənkəran', age: 41 }] }, m.TEAM, m.DEPTS);
  assert.equal(v.ok, true, v.errors.join());
  N.applySetup(v.config, m);
  const P = m.PERSONAS;
  assert.equal(P.designer.from, 'Yevlax'); assert.equal(P.designer.age, 29); assert.equal(P.designer.bio, 'Beş ildir brendlər üçün dizayn edir.');
  assert.equal(P.copy.from, 'Gəncə', 'şirkətin şəhəri'); assert.match(P.copy.bio, /My Group komandasında/); assert.ok(!P.copy.bio.includes('Şəki'));
  assert.equal(P.smm.from, 'Şəki'); assert.notEqual(P.smm.bio, undefined); assert.ok(!/komandasında .* işləyir\.$/.test(P.smm.bio), 'adı dəyişməyənin hekayəsi qalır');
  assert.equal(P.x1.from, 'Lənkəran'); assert.equal(P.x1.age, 41);
  for (const bad of [{ staff: { copy: { about: { age: 12 } } } }, { staff: { copy: { about: { city: '<b>' } } } }, { staff: { copy: { about: { bio: 'x'.repeat(401) } } } }, { extra: [{ name: 'Ad', role: 'Rol', age: 99 }] }])
    assert.equal(N.validateSetup(bad, m.TEAM, m.DEPTS).ok, false, JSON.stringify(bad));
  N.applySetup({}, m);
  assert.equal(m.PERSONAS.designer.from, orig.from); assert.equal(m.PERSONAS.designer.bio, orig.bio); assert.equal(m.PERSONAS.designer.age, orig.age);
});

test('ofis dizaynı: yeni seçimlər, bayram bəzəyi tarixə görə, Drive qovluğu', async () => {
  const N = await import('../public/naming.js'); const m = await import('../public/team.js');
  const v = N.validateSetup({ look: { wall: 'yasil', floor: 'ag-taxta', furniture: 'qara', chairs: 'goy', plants: 'cox', art: 'sade', light: 'soyuq', decor: 'auto' },
    drive: { folderId: '1AbCdEfGhIjKlMnOpQrStUv', folderName: 'My Group işləri', auto: true } }, m.TEAM, m.DEPTS);
  assert.equal(v.ok, true, v.errors.join());
  assert.deepEqual(v.config.look, { wall: 'yasil', floor: 'ag-taxta', furniture: 'qara', chairs: 'goy', plants: 'cox', art: 'sade', light: 'soyuq', decor: 'auto' });
  assert.deepEqual(v.config.drive, { folderId: '1AbCdEfGhIjKlMnOpQrStUv', folderName: 'My Group işləri', auto: true });
  for (const bad of [{ look: { chairs: 'qızıl' } }, { look: { decor: 'halloween' } }, { drive: { folderId: '../../x' } }, { drive: { folderId: '1AbCdEfGhIjKlMnOp', folderName: '<script>' } }])
    assert.equal(N.validateSetup(bad, m.TEAM, m.DEPTS).ok, false, JSON.stringify(bad));
  const D = (mo, d) => N.decorFor({ decor: 'auto' }, new Date(2026, mo - 1, d));
  assert.equal(D(12, 20), 'yeni-il'); assert.equal(D(1, 10), 'yeni-il'); assert.equal(D(1, 20), ''); assert.equal(D(3, 20), 'novruz'); assert.equal(D(7, 1), '');
  assert.equal(N.decorFor({ decor: 'ad-gunu' }, new Date(2026, 6, 1)), 'ad-gunu'); assert.equal(N.decorFor({}, new Date()), ''); assert.equal(N.decorFor({ decor: 'pis' }), '');
});
