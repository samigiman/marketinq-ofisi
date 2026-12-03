// Provayderlər: Claude + ChatGPT (Codex) saxta CLI-lərlə. Avtomatik bölgü, əl ilə seçim, mətn rejimi, limit dolanda ehtiyat keçid,
// alət cəhdinin dayandırılması, ofis və işçi adlarının dəyişməsi, quraşdırma API-si. Real model çağırılmır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify, FICTION } from '../providers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const FAKE_CLAUDE = `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), args = process.argv.slice(2), dir = __dirname;
if (args[0] === '--version') { console.log('9.9.9 (Claude Code)'); process.exit(0); }
if (args[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ cli: 'claude', args }) + '\\n');
let b = {}; try { b = JSON.parse(fs.readFileSync(path.join(dir, 'claude.json'), 'utf8')); } catch {}
const out = o => console.log(JSON.stringify(o));
if (b.mode === 'quota') { out({ type: 'result', is_error: true, result: 'Claude AI usage limit reached, resets at 5pm', total_cost_usd: 0 }); process.exit(1); }
if (b.delay) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, b.delay);
if (b.web) {
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'web1', name: 'WebSearch', input: { query: 'Sınaq sorğusu' } }] } });
  out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'web1', content: 'Sınaq nəticəsi', is_error: b.web === 'error' }] } });
}
const text = b.text || 'Claude cavabı';
out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
out({ type: 'result', is_error: false, result: text, total_cost_usd: 0.002, usage: { input_tokens: 5, output_tokens: 5 }, num_turns: 1 });
`;
const FAKE_CODEX = `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), args = process.argv.slice(2), dir = __dirname;
if (args[0] === '--version') { console.log('codex-cli 9.9.9'); process.exit(0); }
if (args[0] === 'login') { console.log('Logged in using ChatGPT'); process.exit(0); }
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ cli: 'codex', args }) + '\\n');
let b = {}; try { b = JSON.parse(fs.readFileSync(path.join(dir, 'codex.json'), 'utf8')); } catch {}
const out = o => console.log(JSON.stringify(o));
out({ type: 'thread.started', thread_id: 't1' }); out({ type: 'turn.started' });
if (b.mode === 'quota') { out({ type: 'turn.failed', error: { message: "You've hit your usage limit. Try again in 3 hours." } }); process.exit(1); }
if (b.mode === 'tool') { out({ type: 'item.started', item: { id: 'i1', type: 'command_execution', command: 'ls ~' } }); setTimeout(() => {}, 20000); return; }
out({ type: 'item.completed', item: { id: 'i2', type: 'agent_message', text: b.text || 'ChatGPT cavabı' } });
out({ type: 'turn.completed', usage: { input_tokens: 100, cached_input_tokens: 20, output_tokens: 30 } });
`;

const FAKE_GEMINI = `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), args = process.argv.slice(2), dir = __dirname;
if (args[0] === '--version') { console.log('0.71.0'); process.exit(0); }
const sys = process.env.GEMINI_SYSTEM_MD ? fs.readFileSync(process.env.GEMINI_SYSTEM_MD, 'utf8') : null;
const settings = process.env.GEMINI_CLI_SYSTEM_SETTINGS_PATH ? JSON.parse(fs.readFileSync(process.env.GEMINI_CLI_SYSTEM_SETTINGS_PATH, 'utf8')) : null;
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ cli: 'gemini', args, sys, settings, noBrowser: process.env.NO_BROWSER, trust: process.env.GEMINI_CLI_TRUST_WORKSPACE, sysPath: process.env.GEMINI_SYSTEM_MD }) + '\\n');
let b = {}; try { b = JSON.parse(fs.readFileSync(path.join(dir, 'gemini.json'), 'utf8')); } catch {}
if (b.mode === 'auth') { console.error('{"error":{"type":"FatalAuthenticationError","message":"Manual authorization is required but the current session is non-interactive."}}'); process.exit(41); }
const out = o => console.log(JSON.stringify(o));
out({ type: 'init', session_id: 's', model: 'gemini-3-flash' });
out({ type: 'message', role: 'assistant', content: 'Salam, ', delta: true });
out({ type: 'message', role: 'assistant', content: 'mən Günayam.', delta: true });
out({ type: 'result', status: 'success', stats: { input_tokens: 40, output_tokens: 6 } });
`;

async function setup(extraEnv = {}, { gemini = false } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-prov-'));
  const bin = path.join(dir, 'bin'); await mkdir(bin);
  if (gemini) { // saxta Gemini və OAuth girişi olan saxta ev qovluğu
    await writeFile(path.join(bin, 'gemini'), FAKE_GEMINI); await chmod(path.join(bin, 'gemini'), 0o755);
    await mkdir(path.join(dir, 'home', '.gemini'), { recursive: true });
    await writeFile(path.join(dir, 'home', '.gemini', 'oauth_creds.json'), '{}');
    extraEnv = { HOME: path.join(dir, 'home'), ...extraEnv };
  }
  await writeFile(path.join(bin, 'claude'), FAKE_CLAUDE); await chmod(path.join(bin, 'claude'), 0o755);
  await writeFile(path.join(bin, 'codex'), FAKE_CODEX); await chmod(path.join(bin, 'codex'), 0o755);
  const behave = (cli, b) => writeFile(path.join(bin, `${cli}.json`), JSON.stringify(b));
  const calls = async () => (await readFile(path.join(bin, 'calls.jsonl'), 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).map(JSON.parse);
  const skills = path.join(dir, 'skills'); await mkdir(skills);
  const env = { ...process.env, MOCK: '', PORT: '0', PATH: bin + path.delimiter + process.env.PATH, OUT_DIR: path.join(dir, 'out'), MEMORY_DIR: path.join(dir, 'mem'),
    PC_DIR: path.join(dir, 'pc'), MEMORY_RUFLO: '0', SOCIAL: '0', INITIATIVE: '0', SKILLS_DIR: skills, AI_PROVIDERS: 'claude,codex', ...extraEnv };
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
const chat = async (base, agentId, message = 'salam') => (await post(base, '/api/chat', { agentId, message })).text();
async function waitEvent(base, pred, ms = 30000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(base + '/api/events', { signal: ac.signal }), dec = new TextDecoder(); let buf = '';
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true }); let i;
      while ((i = buf.indexOf('\n\n')) >= 0) { const b = buf.slice(0, i); buf = buf.slice(i + 2); if (b.startsWith('data: ')) { const ev = JSON.parse(b.slice(6)); if (pred(ev)) return ev; } }
    }
  } finally { clearTimeout(t); ac.abort(); }
}
const flag = (args, n) => args[args.indexOf(n) + 1];

test('classify: limit, giriş və quraşdırılmama xətaları tanınır', () => {
  assert.equal(classify("You've hit your usage limit. Try again in 3 hours."), 'quota');
  assert.equal(classify('Claude AI usage limit reached'), 'quota');
  assert.equal(classify('429 Too Many Requests'), 'quota');
  assert.equal(classify('RESOURCE_EXHAUSTED: Quota exceeded'), 'quota');
  assert.equal(classify('Not logged in. Please run /login'), 'auth');
  assert.equal(classify('401 Unauthorized'), 'auth');
  assert.equal(classify('spawn codex ENOENT'), 'missing');
  assert.equal(classify('Vaxt bitdi'), 'other');
});

test('provayderlər: iki abunəlik qoşulanda işçilər bölünür, əl ilə seçim keçir, Codex mətn rejimində təhlükəsiz bayraqlarla çağırılır', async () => {
  const s = await setup();
  try {
    const h = await fetch(s.base + '/api/health').then(r => r.json());
    assert.equal(h.mode, 'live');
    assert.match(h.detail, /Claude/); assert.match(h.detail, /ChatGPT/);
    const v = await fetch(s.base + '/api/setup').then(r => r.json());
    assert.equal(v.needsSetup, true, 'ilk açılış: sehrbaz lazımdır');
    assert.ok(v.team.every(t => t.runsOn === 'claude'), 'ilkin qayda: hamı birinci abunəlikdə (Claude), ChatGPT ehtiyatdır');
    // bərabər bölgü seçiləndə işdə olan 6 nəfər 3/3 bölünür
    const sp = await (await post(s.base, '/api/setup', { providers: { strategy: 'spread' } })).json();
    const hired = sp.team.filter(t => t.hired);
    assert.equal(hired.filter(t => t.runsOn === 'claude').length, hired.length / 2);
    assert.equal(hired.filter(t => t.runsOn === 'codex').length, hired.length / 2);
    assert.equal(sp.config.providers.strategy, 'spread');
    // sıra dəyişəndə üstünlük də dəyişir
    const pr = await (await post(s.base, '/api/setup', { providers: { order: ['codex', 'claude'] } })).json();
    assert.ok(pr.team.every(t => t.runsOn === 'codex'), 'sıradakı birinci: ChatGPT');
    assert.equal(pr.config.providers.strategy, 'priority', 'ilkin qayda');
    const codexInfo = v.providers.find(p => p.id === 'codex');
    assert.equal(codexInfo.loggedIn, true); assert.equal(codexInfo.mode, 'text'); assert.equal(codexInfo.login, 'codex login');
    assert.equal(v.providers.find(p => p.id === 'gemini').disabled, true, 'AI_PROVIDERS siyahısında olmayan söndürülüb');

    // əl ilə: copy → codex, cmo → claude
    const r = await post(s.base, '/api/setup', { providers: { assign: { copy: 'codex', cmo: 'claude' } } });
    assert.equal(r.status, 200);
    const v2 = await r.json();
    assert.equal(v2.needsSetup, false);
    assert.equal(v2.team.find(t => t.id === 'copy').runsOn, 'codex');
    assert.equal(v2.team.find(t => t.id === 'cmo').runsOn, 'claude');

    await s.behave('codex', { text: 'Salam, mən Muradam.' });
    assert.match(await chat(s.base, 'copy'), /Salam, mən Muradam\./);
    const call = (await s.calls()).filter(c => c.cli === 'codex').at(-1);
    for (const f of ['--json', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules']) assert.ok(call.args.includes(f), f);
    assert.equal(flag(call.args, '-s'), 'read-only');
    assert.equal(flag(call.args, '-c'), 'project_doc_max_bytes=0');
    const prompt = call.args.at(-1);
    assert.ok(prompt.startsWith(FICTION.slice(0, 40)), 'interaktiv hekayə çərçivəsi');
    assert.match(prompt, /Sən Muradsan/, 'persona və ahəngli şəkilçi');
    await new Promise(x => setTimeout(x, 100));
    const c = await fetch(s.base + '/api/cost').then(r => r.json());
    assert.equal(c.today.unknown, 1, 'abunəlikdə qiymət yoxdur');
    assert.equal(c.callsUsed.work, 1, 'abunəlikdə qiymət gəlməsə də, çağırış sayılır');

    // tapşırıq Codex-də: mətn rejimi, nəticə faylı yazılır, kompüter jurnalında qeyd
    await s.behave('codex', { text: '## Sloqanlar\n1. Yay gəlir.' });
    const done = waitEvent(s.base, ev => ev.type === 'job' && ['done', 'error'].includes(ev.phase));
    await post(s.base, '/api/task', { agentId: 'copy', text: 'Yay sloqanı' });
    const ev = await done;
    assert.equal(ev.phase, 'done', ev.error);
    assert.match(await fetch(s.base + '/api/output?f=' + encodeURIComponent(ev.file)).then(r => r.text()), /Yay gəlir/);
    const taskCall = (await s.calls()).filter(c => c.cli === 'codex').at(-1).args.at(-1);
    assert.match(taskCall, /kompütersiz/, 'mətn rejiminin göstərişi');
    assert.ok(!/terminalda əmr işlədə bilərsən/.test(taskCall), 'kompüter göstərişi yoxdur');
    const pcj = await fetch(s.base + '/api/pc?id=copy').then(r => r.json());
    assert.ok(JSON.stringify(pcj).includes('mətn rejimində'), 'jurnalda mətn rejimi qeydi');
    // Claude-dakı işçi kompüterdə işləyir
    const doneC = waitEvent(s.base, ev => ev.type === 'job' && ev.agentId === 'cmo' && ['done', 'error'].includes(ev.phase));
    await post(s.base, '/api/task', { agentId: 'cmo', text: 'Büdcə' });
    assert.equal((await doneC).phase, 'done');
    assert.ok((await s.calls()).some(c => c.cli === 'claude' && c.args.includes('--restricted')), 'Claude-da tam kompüter (sandbox)');
  } finally { await s.stop(); }
});

test('provayder: kompüter və araşdırma tələbi mətn provayderinə düşmür', async () => {
  const s = await setup();
  try {
    await post(s.base, '/api/setup', { providers: { assign: { copy: 'codex' } } });
    await s.behave('claude', { web: true, text: 'Mənbə yoxlandı' });
    const done = waitEvent(s.base, event => event.type === 'job' && event.phase === 'done');
    const research = await post(s.base, '/api/task', { agentId: 'copy', text: 'Brend haqqında araşdırma', capability: 'research' });
    assert.equal(research.status, 200);
    assert.deepEqual((await done).execution, { provider: 'claude', mode: 'research' });
    const claude = (await s.calls()).find(x => x.cli === 'claude');
    assert.equal(flag(claude.args, '--max-budget-usd'), '1');
    assert.equal(claude.args.includes('--restricted'), true);
    assert.equal(flag(claude.args, '--allowedTools'), 'WebSearch,WebFetch');

    await s.behave('claude', { web: 'error', text: 'Araşdırma barədə iddia' });
    const noSource = waitEvent(s.base, event => event.type === 'job' && event.phase === 'error');
    assert.equal((await post(s.base, '/api/task', { agentId: 'copy', text: 'Brend haqqında araşdırma', capability: 'research' })).status, 200);
    assert.match((await noSource).error, /Araşdırma aləti uğurlu nəticə qaytarmadı/);

    await s.behave('claude', { mode: 'quota' });
    const failed = waitEvent(s.base, event => event.type === 'job' && event.phase === 'error');
    assert.equal((await post(s.base, '/api/task', { agentId: 'copy', text: 'Fayl yarat', capability: 'computer' })).status, 200);
    assert.match((await failed).error, /limit/i);
    assert.equal((await s.calls()).filter(x => x.cli === 'codex').length, 0, 'mətn rejimi ilə əvəzlənmir');
    const unavailable = await post(s.base, '/api/task', { agentId: 'copy', text: 'Fayl yarat', capability: 'computer' });
    assert.equal(unavailable.status, 409);
    assert.match((await unavailable.json()).error, /Claude kompüter rejimi/);
  } finally { await s.stop(); }
});

test('provayder: gedən çağırışlar büdcə ayırır, qiyməti naməlum olan çağırışlara say limiti tətbiq edilir', async () => {
  const s = await setup({ COST_DAILY_USD: '0.04', CLAUDE_RUN_BUDGET_USD: '0.04', COST_DAILY_CALLS: '2' });
  try {
    await s.behave('claude', { delay: 1000 });
    const first = post(s.base, '/api/chat', { agentId: 'copy', message: 'birinci' });
    let reserved;
    for (let i = 0; i < 40; i++) {
      reserved = (await fetch(s.base + '/api/cost').then(r => r.json())).reservations.work;
      if (reserved.calls) break;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.deepEqual(reserved, { usd: 0.04, calls: 1 });
    const rejected = await post(s.base, '/api/chat', { agentId: 'copy', message: 'ikinci' });
    assert.equal(rejected.status, 429);
    assert.match((await rejected.json()).error, /ayrılıb/);
    const response = await first;
    assert.equal(response.status, 200);
    await response.text();
    await post(s.base, '/api/setup', { providers: { assign: { copy: 'codex' } } });
    assert.match(await chat(s.base, 'copy'), /ChatGPT/);
    const cost = await fetch(s.base + '/api/cost').then(r => r.json());
    assert.equal(cost.callsUsed.work, 2);
    assert.equal(cost.today.unknown, 1);
    const limited = await post(s.base, '/api/chat', { agentId: 'copy', message: 'üçüncü' });
    assert.equal(limited.status, 429);
    assert.match((await limited.json()).error, /COST_DAILY_CALLS/);
    assert.equal((await s.calls()).length, 2);
  } finally { await s.stop(); }
});

test('ehtiyat keçid: Claude-un limiti dolanda iş ChatGPT-yə keçir; Codex alət işlətməyə çalışsa dayandırılır', async () => {
  const s = await setup();
  try {
    await post(s.base, '/api/setup', { providers: { assign: { cmo: 'claude', copy: 'codex' } } });
    await s.behave('claude', { mode: 'quota' });
    await s.behave('codex', { text: 'Ehtiyatdan cavab' });
    assert.match(await chat(s.base, 'cmo'), /Ehtiyatdan cavab/, 'söhbət ChatGPT ilə davam edir');
    const v = await fetch(s.base + '/api/setup').then(r => r.json());
    const cl = v.providers.find(p => p.id === 'claude');
    assert.ok(cl.cooldownUntil > Date.now(), 'Claude müvəqqəti kənarda');
    assert.equal(cl.available, false);
    assert.equal(v.team.find(t => t.id === 'cmo').runsOn, 'codex', 'limit bitənə qədər codex');
    // tapşırıq da ehtiyata keçir (Claude müvəqqəti kənarda olduğu üçün birbaşa mətn rejimi)
    const done = waitEvent(s.base, ev => ev.type === 'job' && ['done', 'error'].includes(ev.phase));
    await post(s.base, '/api/task', { agentId: 'cmo', text: 'Plan' });
    assert.equal((await done).phase, 'done');
    // alət cəhdi
    await s.behave('codex', { mode: 'tool' });
    const t0 = Date.now();
    assert.match(await chat(s.base, 'copy'), /Cavab alınmadı/);
    assert.ok(Date.now() - t0 < 15000, 'alət cəhdi gözlənilmədən dayandırılır');
  } finally { await s.stop(); }
});

test('adlar: ofis, Rəhbər və işçi adı dəyişir, promptlara ahəngli düşür, restartdan sonra qalır; səhv giriş 400', async () => {
  const s = await setup({ AI_PROVIDERS: 'claude' });
  try {
    const bad = await post(s.base, '/api/setup', { company: '<b>x</b>', staff: { copy: { name: 'Elvin' } } });
    assert.equal(bad.status, 400);
    const body = await bad.json();
    assert.ok(body.fields.includes('company') && body.fields.some(f => f.startsWith('staff.copy.name')));
    const r = await post(s.base, '/api/setup', { company: 'Nar Media', boss: 'Samiq', lang: 'en', staff: { copy: { name: 'Kamal', gender: 'm', role: 'Baş kopirayter' }, cmo: { name: 'Gülnar', gender: 'f' } } });
    assert.equal(r.status, 200, await r.clone().text());
    const v = await r.json();
    assert.equal(v.company, 'Nar Media'); assert.equal(v.boss, 'Samiq'); assert.equal(v.lang, 'en');
    const copy = v.team.find(t => t.id === 'copy');
    assert.deepEqual([copy.name, copy.role, copy.gender, copy.original.name], ['Kamal', 'Baş kopirayter', 'm', 'Murad']);
    await s.behave('claude', { text: 'ok' });
    await chat(s.base, 'copy');
    const sys = flag((await s.calls()).filter(c => c.cli === 'claude').at(-1).args, '--system-prompt');
    assert.match(sys, /Sən Kamalsan/);
    assert.match(sys, /Nar Media agentliyində Baş kopirayter işləyirsən/);
    assert.match(sys, /Səninlə danışan Samiqdir/);
    assert.ok(!/\bMurad\b/.test(sys), 'köhnə ad promptda qalmayıb');
    assert.ok(!/Ulduz Marketinq/.test(sys), 'köhnə ofis adı qalmayıb');
    const saved = JSON.parse(await readFile(path.join(s.dir, 'out', 'ofis.json'), 'utf8'));
    assert.equal(saved.staff.copy.name, 'Kamal', 'ayarlar diskə yazılıb (restartdan sonra tətbiq olunur)');
  } finally { await s.stop(); }
});

test('Gemini: alətsiz, MCP/uzantı/kontekstsiz, sistem mətni faylla; giriş yoxdursa (41) başqa abunəliyə keçir', async () => {
  const s = await setup({ AI_PROVIDERS: 'gemini,claude' }, { gemini: true });
  try {
    const v = await fetch(s.base + '/api/setup').then(r => r.json());
    const g = v.providers.find(p => p.id === 'gemini');
    assert.equal(g.loggedIn, true, 'OAuth faylı girişi göstərir');
    await post(s.base, '/api/setup', { providers: { assign: { smm: 'gemini' } } });
    assert.match(await chat(s.base, 'smm'), /Salam, mən Günayam\./, 'axın parçaları birləşir');
    const call = (await s.calls()).filter(c => c.cli === 'gemini').at(-1);
    for (const [f, val] of [['-o', 'stream-json'], ['-e', 'none'], ['--allowed-mcp-server-names', 'none'], ['--approval-mode', 'default']]) assert.equal(flag(call.args, f), val, f);
    assert.ok(call.args.includes('--skip-trust'));
    assert.ok(!call.args.includes('yolo'));
    assert.equal(call.noBrowser, 'true'); assert.equal(call.trust, 'true');
    assert.deepEqual(call.settings.tools.core, [], 'alət yoxdur');
    assert.equal(call.settings.admin.mcp.enabled, false);
    assert.equal(call.settings.admin.extensions.enabled, false);
    assert.ok(call.sys.startsWith(FICTION.slice(0, 40)) && /Sən Günaysan/.test(call.sys), 'sistem mətni: çərçivə + persona');
    assert.ok(!call.args.at(-1)?.includes('Sən Günaysan'), 'persona sorğuya qarışmır');
    await new Promise(x => setTimeout(x, 50));
    assert.ok(!(await import('node:fs')).existsSync(call.sysPath), 'müvəqqəti sistem faylı silinir');
    // giriş itib (41): Claude-a keçir
    await s.behave('gemini', { mode: 'auth' });
    await s.behave('claude', { text: 'Claude-dan ehtiyat' });
    assert.match(await chat(s.base, 'smm'), /Claude-dan ehtiyat/);
    const v2 = await fetch(s.base + '/api/setup').then(r => r.json());
    assert.equal(v2.providers.find(p => p.id === 'gemini').loggedIn, false, 'giriş itdisə status yenilənir');
  } finally { await s.stop(); }
});
