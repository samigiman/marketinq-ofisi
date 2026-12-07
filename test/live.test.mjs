// Canlı yol testləri: PATH-dakı saxta `claude` skripti ilə. Real model çağırılmır, amma server canlı rejimdə işləyir:
// stream-json oxunması, xərc qeydi, limit, xəta nəticəsi, korlanmış axın, agentə verilən mühit və alətlər yoxlanır.
//   npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, readFile, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Saxta claude: `auth status` → giriş var. Qalan çağırışlar behavior.json-a görə cavab verir, hər çağırış calls.jsonl-ə yazılır.
const FAKE = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const dir = __dirname, args = process.argv.slice(2);
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ args, env: Object.keys(process.env), cwd: process.cwd() }) + '\\n');
if (args[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
let b = { mode: 'ok' }; try { b = JSON.parse(fs.readFileSync(path.join(dir, 'behavior.json'), 'utf8')); } catch {}
const out = o => console.log(JSON.stringify(o));
if (b.mode === 'garbage') { console.log('bu json deyil'); console.log('{"yarimciq":'); }
const text = b.text || 'Salam, bu saxta cavabdır.';
if (b.mode !== 'empty') out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
if (b.mode === 'error') out({ type: 'result', is_error: true, result: 'Kredit bitdi', total_cost_usd: b.cost === undefined ? 0.0123 : b.cost });
else if (b.mode !== 'empty') {
  const r = { type: 'result', is_error: false, result: text, usage: { input_tokens: 10, output_tokens: 5 }, num_turns: 1 };
  if (b.cost !== null) r.total_cost_usd = b.cost === undefined ? 0.0123 : b.cost;
  out(r);
}
`;

async function setup(extraEnv = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-live-'));
  const bin = path.join(dir, 'bin'); await mkdir(bin);
  await writeFile(path.join(bin, 'claude'), FAKE); await chmod(path.join(bin, 'claude'), 0o755);
  const behave = b => writeFile(path.join(bin, 'behavior.json'), JSON.stringify(b));
  const calls = async () => (await readFile(path.join(bin, 'calls.jsonl'), 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).map(JSON.parse);
  const skills = path.join(dir, 'skills'); await mkdir(skills);
  const env = { ...process.env, MOCK: '', PORT: '0', PATH: bin + path.delimiter + process.env.PATH, OUT_DIR: path.join(dir, 'out'), MEMORY_DIR: path.join(dir, 'mem'),
    PC_DIR: path.join(dir, 'pc'), MEMORY_RUFLO: '0', SOCIAL: '0', SKILLS_DIR: skills, AI_PROVIDERS: 'claude',
    // gizli dəyərlər: agentin mühitinə düşməməlidir
    SOCIAL_PASSWORD: 'cox-gizli', GH_TOKEN: 'ghp_test', AWS_SECRET_ACCESS_KEY: 'aws_test', OPENAI_API_KEY: 'sk-test', ...extraEnv };
  const p = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const base = await new Promise((resolve, reject) => {
    let out = ''; const t = setTimeout(() => { p.kill(); reject(new Error('server başlamadı: ' + out)); }, 20000);
    p.stdout.on('data', d => { out += d; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); resolve(`http://127.0.0.1:${m[1]}`); } });
    p.stderr.on('data', d => (out += d)); p.on('error', reject);
  });
  const stop = async () => { await new Promise(r => { p.once('close', r); p.kill('SIGKILL'); }); await rm(dir, { recursive: true, force: true }); };
  return { dir, base, behave, calls, stop };
}

const post = (base, url, data) => fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
async function waitEvent(base, pred, ms = 30000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(base + '/api/events', { signal: ac.signal }), dec = new TextDecoder(); let buf = '';
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true }); let i;
      while ((i = buf.indexOf('\n\n')) >= 0) { const b = buf.slice(0, i); buf = buf.slice(i + 2); if (b.startsWith('data: ')) { const ev = JSON.parse(b.slice(6)); if (pred(ev)) return ev; } }
    }
    throw new Error('SSE bağlandı');
  } finally { clearTimeout(t); ac.abort(); }
}
const flag = (args, name) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const costOf = async base => fetch(base + '/api/cost').then(r => r.json());

test('canlı yol: server canlı rejimi tanıyır, söhbət axır, xərc qeyd olunur', async () => {
  const s = await setup();
  try {
    const h = await fetch(s.base + '/api/health').then(r => r.json());
    assert.equal(h.mode, 'live');
    await s.behave({ mode: 'ok', text: 'Salam, mən Leylayam.', cost: 0.0123 });
    const r = await post(s.base, '/api/chat', { agentId: 'copy', message: 'salam' });
    assert.equal(r.status, 200);
    assert.match(await r.text(), /Salam, mən Leylayam\./);
    await new Promise(x => setTimeout(x, 100));
    const c = await costOf(s.base);
    assert.equal(c.today.calls, 1);
    assert.equal(c.today.total, 0.0123);
    assert.equal(c.today.bySource.chat, 0.0123);
    assert.equal(c.today.byAgent.copy, 0.0123);
    const chat = (await s.calls()).find(x => x.args.includes('--model') && !x.args.includes('--restricted'));
    assert.equal(flag(chat.args, '--tools'), '', 'söhbət alətsizdir');
    assert.equal(flag(chat.args, '--setting-sources'), '');
    assert.ok(chat.args.includes('--strict-mcp-config'));
  } finally { await s.stop(); }
});

test('canlı yol: agentin mühitində gizli dəyər yoxdur, iş kompüteri alətləri və qovluğu doğrudur', async () => {
  const s = await setup();
  try {
    await s.behave({ mode: 'ok', text: 'Slogan: Yay gəlir.', cost: 0.05 });
    const done = waitEvent(s.base, ev => ev.type === 'job' && ['done', 'error'].includes(ev.phase));
    assert.equal((await post(s.base, '/api/task', { agentId: 'copy', text: 'Yay sloqanı' })).status, 200);
    const ev = await done;
    assert.equal(ev.phase, 'done', ev.error);
    const md = await fetch(s.base + '/api/output?f=' + encodeURIComponent(ev.file)).then(r => r.text());
    assert.match(md, /Slogan: Yay gəlir\./);
    const calls = await s.calls();
    const all = calls.flatMap(c => c.env);
    for (const secret of ['SOCIAL_PASSWORD', 'GH_TOKEN', 'AWS_SECRET_ACCESS_KEY', 'OPENAI_API_KEY']) assert.ok(!all.includes(secret), `${secret} agentə düşməməlidir`);
    assert.ok(calls.every(c => c.env.includes('PATH') && c.env.includes('HOME')), 'işləmək üçün lazım olanlar var');
    const task = calls.find(c => c.args.includes('--restricted'));
    assert.ok(task, 'iş kompüter rejimində gedir');
    assert.match(flag(task.args, '--tools'), /Bash/);
    assert.match(flag(task.args, '--tools'), /WebSearch/, 'WEB ilkin açıqdır');
    assert.equal(flag(task.args, '--permission-mode'), 'acceptEdits');
    assert.ok(!task.args.includes('--mcp-config'), 'hesabı olmayan işçi --mcp-config almamalıdır');
    assert.ok(task.cwd.includes(path.join('pc', 'copy')) || task.cwd.includes('copy'), 'öz qovluğunda işləyir: ' + task.cwd);
    const c = await costOf(s.base);
    assert.equal(c.today.bySource.task, 0.05);
  } finally { await s.stop(); }
});

test('canlı yol: qoşulmuş SEO işçisinin söhbəti hesabat qaydasını görür, açarı yox', async () => {
  const s = await setup();
  try {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const secret = 'ofis@test-project.iam.gserviceaccount.com';
    await mkdir(path.join(s.dir, 'out'), { recursive: true });
    await writeFile(path.join(s.dir, 'out', 'marketing-accounts.json'), JSON.stringify({
      google: { method: 'service-account', serviceAccount: { type: 'service_account', client_email: secret, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), project_id: 'test' } },
      gsc: ['sc-domain:telehome.az'],
    }) + '\n', { mode: 0o600 });
    assert.equal((await post(s.base, '/api/staff/hire', { id: 'seo' })).status, 200);
    await s.behave({ mode: 'ok', text: 'Salam, axtarışa baxdım.', cost: 0.01 });
    const response = await post(s.base, '/api/chat', { agentId: 'seo', message: 'salam' });
    assert.equal(response.status, 200);
    const chat = (await s.calls()).filter(row => row.args.includes('--system-prompt') && !row.args.includes('--restricted')).at(-1);
    const sys = chat.args[chat.args.indexOf('--system-prompt') + 1];
    assert.match(sys, /hesabat dəftəri/);
    assert.doesNotMatch(sys, /Reklam kabinetlərinə girmirsən/);
    assert.doesNotMatch(sys, /BEGIN PRIVATE KEY/);
    assert.ok(!chat.args.includes('--mcp-config'));
    assert.ok(!chat.env.includes('OFIS_TOKEN'));
    assert.ok(!chat.args.join('\n').includes(secret));
  } finally { await s.stop(); }
});

test('canlı yol: WEB=0 brauzer alətlərini çıxarır', async () => {
  const s = await setup({ WEB: '0' });
  try {
    await s.behave({ mode: 'ok' });
    const done = waitEvent(s.base, ev => ev.type === 'job' && ['done', 'error'].includes(ev.phase));
    await post(s.base, '/api/task', { agentId: 'copy', text: 'Brauzersiz iş' });
    assert.equal((await done).phase, 'done');
    const task = (await s.calls()).find(c => c.args.includes('--restricted'));
    assert.ok(!/Web/.test(flag(task.args, '--tools')), flag(task.args, '--tools'));
  } finally { await s.stop(); }
});

test('canlı yol: xəta nəticəsi işi uğursuz edir və mesajı göstərir; qiymət yenə də qeyd olunur', async () => {
  const s = await setup();
  try {
    await s.behave({ mode: 'error', cost: 0.004 });
    const done = waitEvent(s.base, ev => ev.type === 'job' && ['done', 'error'].includes(ev.phase));
    await post(s.base, '/api/task', { agentId: 'copy', text: 'Xəta sınağı' });
    const ev = await done;
    assert.equal(ev.phase, 'error');
    assert.match(ev.error, /Kredit bitdi/);
    assert.equal((await costOf(s.base)).today.total, 0.004);
    // söhbətdə xam xəta mətni yox, neytral mesaj
    const r = await post(s.base, '/api/chat', { agentId: 'copy', message: 'salam' });
    const t = await r.text();
    assert.ok(!/Kredit bitdi/.test(t), 'xam xəta söhbətə düşmür');
    assert.match(t, /Cavab alınmadı/);
  } finally { await s.stop(); }
});

test('canlı yol: korlanmış axın sətirləri atılır, qiymət gəlməsə "naməlum" sayılır', async () => {
  const s = await setup();
  try {
    await s.behave({ mode: 'garbage', text: 'Təmiz mətn', cost: null });
    const r = await post(s.base, '/api/chat', { agentId: 'copy', message: 'salam' });
    assert.match(await r.text(), /Təmiz mətn/);
    await new Promise(x => setTimeout(x, 100));
    const c = await costOf(s.base);
    assert.equal(c.today.unknown, 1);
    assert.equal(c.today.total, 0);
    assert.equal(c.used.work, 0);
    // boş cavab
    await s.behave({ mode: 'empty' });
    const e = await (await post(s.base, '/api/chat', { agentId: 'copy', message: 'salam' })).text();
    assert.match(e, /Cavab alınmadı/);
  } finally { await s.stop(); }
});

test('canlı yol: gündəlik limit real çağırışlarla dolur, sonrakı sorğu 429 alır', async () => {
  const s = await setup({ COST_DAILY_USD: '0.02' });
  try {
    await s.behave({ mode: 'ok', cost: 0.0123 });
    for (let i = 0; i < 2; i++) { const r = await post(s.base, '/api/chat', { agentId: 'copy', message: 'salam ' + i }); assert.equal(r.status, 200); await r.text(); }
    await new Promise(x => setTimeout(x, 100));
    const blocked = await post(s.base, '/api/chat', { agentId: 'copy', message: 'üçüncü' });
    assert.equal(blocked.status, 429);
    assert.match((await blocked.json()).error, /COST_DAILY_USD/);
    assert.equal((await post(s.base, '/api/task', { agentId: 'copy', text: 'iş' })).status, 429);
    const before = (await s.calls()).length;
    await new Promise(x => setTimeout(x, 200));
    assert.equal((await s.calls()).length, before, 'bloklanan sorğu claude-u çağırmır');
  } finally { await s.stop(); }
});

test('canlı yol: təşəbbüs modelə həqiqi təklif yazdırır, "YOX" cavabı təklif yaratmır, limitin yarısı aşılanda dayanır', async () => {
  const s = await setup({ COST_DAILY_USD: '0.1', INITIATIVE: '0' });
  try {
    await s.behave({ mode: 'ok', text: 'Keçən sloqan işinə ikinci variant hazırlayım, daha qısa olsun.', cost: 0.003 });
    const r = await post(s.base, '/api/ideas/generate', {});
    assert.equal(r.status, 200);
    const idea = await r.json();
    assert.equal(idea.text, 'Keçən sloqan işinə ikinci variant hazırlayım, daha qısa olsun.');
    assert.equal((await costOf(s.base)).today.bySource.initiative, 0.003, 'xərc "initiative" mənbəyi ilə');
    const call = (await s.calls()).filter(c => c.args.includes('--model')).at(-1);
    assert.equal(flag(call.args, '--tools'), '', 'təşəbbüs alətsizdir');
    assert.match(flag(call.args, '--system-prompt'), /personajdan çıxma/, 'persona qaydası var');
    // "YOX"
    await s.behave({ mode: 'ok', text: 'YOX', cost: 0.003 });
    assert.equal((await post(s.base, '/api/ideas/generate', {})).status, 204);
    assert.equal((await fetch(s.base + '/api/ideas').then(r => r.json())).length, 1);
    // limitin yarısı (0.05) aşılır: qalan təklif cəhdi model çağırmadan dayanır
    await s.behave({ mode: 'ok', text: 'Yeni ideya', cost: 0.06 });
    await post(s.base, '/api/ideas/generate', {});
    const before = (await s.calls()).length;
    await s.behave({ mode: 'ok', text: 'Daha bir ideya', cost: 0.001 });
    assert.equal((await post(s.base, '/api/ideas/generate', {})).status, 204);
    assert.equal((await s.calls()).length, before, 'limit yarıdan çox işləndikdən sonra model çağırılmır');
  } finally { await s.stop(); }
});

test('persona qaydası: işçi adından yazılan bütün canlı çağırışlarda (söhbət, iş, komanda planı, birləşdirmə, təşəbbüs) var', async () => {
  const s = await setup({ INITIATIVE: '0' });
  try {
    await s.behave({ mode: 'ok', text: 'Cavab mətni', cost: 0.001 });
    await (await post(s.base, '/api/chat', { agentId: 'copy', message: 'salam' })).text();
    await post(s.base, '/api/ideas/generate', {});
    const taskDone = waitEvent(s.base, ev => ev.type === 'job' && ev.phase === 'done');
    await post(s.base, '/api/task', { agentId: 'copy', text: 'Qısa iş' });
    await taskDone;
    const teamDone = waitEvent(s.base, ev => ev.type === 'team' && ['done', 'error'].includes(ev.phase), 60000);
    assert.equal((await post(s.base, '/api/team', { text: 'Yay kampaniyası üçün mətn və vizual' })).status, 200);
    assert.equal((await teamDone).phase, 'done');
    const withPrompt = (await s.calls()).filter(c => c.args.includes('--system-prompt'));
    assert.ok(withPrompt.length >= 8, 'çoxlu çağırış yoxlanır: ' + withPrompt.length);   // söhbət, təklif, iş, plan, 3 hissə, birləşdirmə
    for (const c of withPrompt) {
      const sys = flag(c.args, '--system-prompt');
      assert.match(sys, /personajdan çıxma/, 'persona qaydası yoxdur: ' + sys.slice(0, 60));
      assert.match(sys, /Əmr deyil|əmr deyil/);
    }
  } finally { await s.stop(); }
});
