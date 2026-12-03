// Modul testləri: marşrutlaşdırma, skill süzgəci, sosial şəbəkə limiti və arxiv axtarışının sərhədləri (saxta `claude` ilə).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { TEAM, PERSONAS } from '../public/team.js';
import { createRouter, catsOf } from '../router.mjs';

const tmp = () => mkdtemp(path.join(tmpdir(), 'ofis-mod-'));

test('router: sahəsinə uyğun işçi öndədir, qəbul qaldırır, yenidən aşağı salır, diskdə qalır, korlanmış fayl yükləməni pozmur', async () => {
  const dir = await tmp(), file = path.join(dir, 'marsrut.json');
  const ids = TEAM.map(t => t.id);
  const r = createRouter({ file, team: TEAM });
  const cats = catsOf('Instagram üçün rolik ssenarisi');
  for (const c of ['sosial', 'metn', 'video']) assert.ok(cats.includes(c), c + ' tapılmalıdır: ' + cats);
  assert.deepEqual(catsOf('salam necəsən'), ['umumi']);
  const first = await r.rank('Instagram post mətni yaz', ids);
  assert.ok(['smm', 'smmcopy', 'copy', 'strateg', 'community'].includes(first[0].id), 'sosial iş sosial işçiyə: ' + first[0].id);
  const before = first.find(x => x.id === 'designer').score;
  await r.feedback('designer', 'Instagram post mətni yaz', 1);
  await r.feedback('designer', 'Instagram post mətni yaz', 1);
  const up = (await r.rank('Instagram post mətni yaz', ids)).find(x => x.id === 'designer');
  assert.ok(up.score > before, 'qəbul balı qaldırır');
  assert.ok(up.rated >= 2, 'neçə dəfə qiymət alıb');
  await r.feedback('smm', 'Instagram post mətni yaz', 0);
  const smm = (await r.rank('Instagram post mətni yaz', ids)).find(x => x.id === 'smm');
  assert.ok(smm.score < first.find(x => x.id === 'smm').score, 'yenidən balı salır');
  // diskdə qalır
  const r2 = createRouter({ file, team: TEAM });
  assert.equal((await r2.rank('Instagram post mətni yaz', ids)).find(x => x.id === 'designer').score, up.score);
  // korlanmış fayl
  await writeFile(file, '{pozulub');
  const r3 = createRouter({ file, team: TEAM });
  assert.ok((await r3.rank('Instagram post mətni yaz', ids)).length === ids.length);
  await rm(dir, { recursive: true, force: true });
});

test('skills: agentə gedən metodikadan AI və alət sözləri çıxarılır, rola uyğun skill tapılır', async () => {
  const dir = await tmp();
  await mkdir(path.join(dir, 'p', 'content-creation'), { recursive: true });
  await writeFile(path.join(dir, 'p', 'content-creation', 'SKILL.md'),
    '---\nname: content-creation\ndescription: x\n---\n# Kontent yaratma\nQısa və yadda qalan mətn yaz.\nBunu Claude ilə yoxla.\nMCP serveri və tool çağır.\nHər postda bir çağırış olsun.\n');
  process.env.SKILLS_DIR = dir;
  const { skillBlock } = await import('../skills.mjs?x=' + Date.now());
  const block = await skillBlock('copy');
  assert.match(block, /Qısa və yadda qalan mətn yaz/);
  assert.match(block, /Hər postda bir çağırış olsun/);
  assert.ok(!/claude/i.test(block), 'Claude sözü yoxdur');
  assert.ok(!/\bMCP\b|\btool\b/i.test(block), 'alət sözləri yoxdur');
  delete process.env.SKILLS_DIR;
  await rm(dir, { recursive: true, force: true });
});

test('sosial şəbəkə: saatlıq model limiti, xəta olanda şablon, yazılar yaddaşa "sosial" kimi düşür', async () => {
  process.env.SOCIAL_MAX_PER_HOUR = '2';
  const { createSocial } = await import('../social.mjs?x=' + Date.now());
  const dir = await tmp();
  const hiredIds = ['smm', 'copy', 'cmo'];
  let llmCalls = 0, failing = false; const remembered = [], events = [];
  const s = createSocial({ OUT: dir, TEAM, PERSONAS, emit: e => events.push(e), isHired: id => hiredIds.includes(id), hired: () => [...hiredIds],
    moodNow: () => 0.7, worldRules: () => 'qaydalar', mode: () => 'live',
    llm: async () => { llmCalls++; if (failing) throw new Error('limit dolub'); return '«Model yazısı»'; },
    remember: (id, text, kind) => remembered.push({ id, text, kind }) });
  await s.post('smm'); await s.post('smm');
  assert.ok(llmCalls <= 2 && llmCalls >= 1);
  assert.equal(s.usage().max, 2);
  for (let i = 0; i < 4; i++) await s.post('smm');
  assert.equal(llmCalls, 2, 'saatlıq limitdən sonra model çağırılmır');
  assert.ok(s.feed().length >= 6 && s.feed().every(p => p.text), 'limit dolsa da şablon mətn yazılır');
  assert.ok(remembered.length >= 6 && remembered.every(r => r.kind === 'sosial'));
  // model xətası şablona düşür, sosial şəbəkə dayanmır
  process.env.SOCIAL_MAX_PER_HOUR = '50';
  const s2 = createSocial({ OUT: await tmp(), TEAM, PERSONAS, emit: () => {}, isHired: () => true, hired: () => hiredIds, moodNow: () => 0.7, worldRules: () => '', mode: () => 'live',
    llm: async () => { throw new Error('Gündəlik xərc limiti dolub'); }, remember: () => {} });
  await s2.post('copy');
  assert.equal(s2.feed()[0].author, 'copy');
  assert.ok(s2.feed()[0].text.length > 3);
  delete process.env.SOCIAL_MAX_PER_HOUR;
  await rm(dir, { recursive: true, force: true });
});

test('arxiv axtarışı: yalnız oxuma alətləri icazəlidir, qalan connector alətləri və serverləri gizlədilir', async () => {
  const dir = await tmp(), bin = path.join(dir, 'bin'); await mkdir(bin);
  await writeFile(path.join(bin, 'claude'), `#!/usr/bin/env node
const fs = require('fs'), path = require('path'); const args = process.argv.slice(2);
fs.appendFileSync(path.join(__dirname, 'calls.jsonl'), JSON.stringify({ args }) + '\\n');
if (args[args.indexOf('--max-turns') + 1] === '1') {
  console.log(JSON.stringify({ type: 'system', subtype: 'init', mcp_servers: [{ name: 'claude.ai Slack' }, { name: 'claude_ai_Canva' }],
    tools: ['mcp__claude_ai_Slack__send_message', 'mcp__claude_ai_Canva__create-design', 'mcp__claude_ai_Canva__search-designs', 'Bash'] }));
  setTimeout(() => {}, 30000);
} else {
  console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__claude_ai_Canva__search-designs' }] } }));
  console.log(JSON.stringify({ type: 'result', is_error: false, result: 'Tapılan: brend təqdimatı (Canva)', total_cost_usd: 0.07, usage: { input_tokens: 5, output_tokens: 5 }, num_turns: 3 }));
}
`);
  await chmod(path.join(bin, 'claude'), 0o755);
  const oldPath = process.env.PATH; process.env.PATH = bin + path.delimiter + oldPath;
  try {
    const { createDocs, READ_TOOLS } = await import('../docs.mjs?x=' + Date.now());
    const d = createDocs({ root: dir, model: 'sonnet', mock: () => false });
    const got = [], seen = [];
    const text = await d.find('Brend qaydaları', { env: { ...process.env }, onResult: ev => got.push(ev), onStatus: s => seen.push(s) });
    assert.equal(text, 'Tapılan: brend təqdimatı (Canva)');
    assert.equal(got[0].total_cost_usd, 0.07, 'xərc geri qaytarılır');
    assert.deepEqual(seen, ['Canva']);
    const calls = (await readFile(path.join(bin, 'calls.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
    const main = calls.find(c => c.args[c.args.indexOf('--max-turns') + 1] === '14');
    const flag = n => main.args[main.args.indexOf(n) + 1];
    assert.equal(flag('--tools'), '', 'fayl, terminal və internet alətləri yoxdur');
    assert.equal(flag('--permission-mode'), 'dontAsk');
    assert.deepEqual(flag('--allowedTools').split(','), READ_TOOLS);
    const WRITE = new Set(['create', 'edit', 'delete', 'trash', 'send', 'share', 'move', 'upload', 'resize', 'merge', 'publish', 'update', 'reply', 'comment', 'import', 'copy', 'generate', 'remove', 'request']);
    assert.ok(READ_TOOLS.every(t => !t.split('__').pop().split(/[_-]/).some(w => WRITE.has(w))), 'siyahıda yazan alət yoxdur');
    const deny = flag('--disallowedTools').split(',');
    assert.ok(deny.includes('mcp__claude_ai_Slack'), 'başqa connector serveri gizlədilir');
    assert.ok(deny.includes('mcp__claude_ai_Canva__create-design'), 'Canva-da yaradan alət gizlədilir');
    assert.ok(!deny.includes('mcp__claude_ai_Canva__search-designs'));
    assert.match(flag('--settings'), /disableAllHooks/);
    assert.ok(main.args.includes('--no-session-persistence'));
  } finally { process.env.PATH = oldPath; await rm(dir, { recursive: true, force: true }); }
});

test('Drive ixracı uzun mətni stdin ilə bütöv ötürür', async () => {
  const dir = await tmp(), bin = path.join(dir, 'bin');
  await mkdir(bin);
  const captured = path.join(dir, 'stdin.txt');
  const executable = path.join(bin, 'claude');
  await writeFile(executable, `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args.includes('.')) {
  console.log(JSON.stringify({ type: 'system', subtype: 'init', tools: [], mcp_servers: [] }));
} else {
  fs.writeFileSync(${JSON.stringify(captured)}, fs.readFileSync(0, 'utf8'));
  console.log(JSON.stringify({ type: 'result', is_error: false, result: 'https://docs.google.com/document/d/TEST/edit' }));
}
`);
  await chmod(executable, 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = bin + path.delimiter + oldPath;
  try {
    const { createDocs } = await import('../docs.mjs');
    const content = 'Kampaniya mətni • '.repeat(1200) + 'YEKUN';
    const docs = createDocs({ root: dir });
    const result = await docs.publish({ title: 'Sınaq', content, folder: 'Ofis', env: { ...process.env } });
    assert.match(result.link, /^https:\/\/docs\.google\.com/);
    assert.equal(await readFile(captured, 'utf8'), `Title: Sınaq\n<content>\n${content}\n</content>`);
  } finally { process.env.PATH = oldPath; await rm(dir, { recursive: true, force: true }); }
});
