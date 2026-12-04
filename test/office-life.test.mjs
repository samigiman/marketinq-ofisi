import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { bakuClock, createOfficeLife } from '../office-life.mjs';
import { createSocial } from '../social.mjs';
import { inquirySourceUrl, validateInquiry } from '../inquiry.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const route = '/api/office-life';
const seedClock = Date.parse('2027-01-04T21:00:00Z');
const roster = [{ id: 'copy', dept: 'content' }, { id: 'analyst', dept: 'perf' }];

test('Bakı növbəsi saat qurşağına, həftənin iş gününə və gecə icazəsinə əsaslanır', () => {
  assert.deepEqual(bakuClock(seedClock), { date: '2027-01-05', minutes: 60, shift: 'after-hours' });
  assert.equal(bakuClock(seedClock, true).shift, 'overnight');
  assert.equal(bakuClock(Date.parse('2027-01-04T04:59:59Z')).shift, 'after-hours');
  assert.equal(bakuClock(Date.parse('2027-01-04T05:00:00Z')).shift, 'day');
  assert.equal(bakuClock(Date.parse('2027-01-04T15:00:00Z')).shift, 'after-hours');
  assert.equal(bakuClock(Date.parse('2027-01-03T05:00:00Z')).shift, 'after-hours');
});

test('avtonom növbə canlı işdən əvvəl icazəni, saatı, iş növünü və gecə limitini yoxlayır', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-heyat-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let now = seedClock, performed = 0;
  let completed;
  const file = path.join(dir, 'life.json');
  const life = createOfficeLife({
    file, mode: () => 'live', now: () => now, candidates: () => roster, available: () => true,
    dayLimit: 3, overnightLimit: 1,
    plan: () => ({ title: 'Daxili iş' }),
    perform: async () => { performed++; return { detail: 'Hazırdır', origin: 'model' }; },
    emit: event => { if (event.phase === 'done') completed?.(event); },
  });
  await life.init();
  await assert.rejects(life.run({ manual: true }), /bağlıdır/);
  await life.configure({ enabled: true, work: false });
  await assert.rejects(life.run(), /İş saatları bitib/);
  await life.configure({ overnight: true });
  await assert.rejects(life.run({ kind: 'work' }), /uyğun boş işçi yoxdur/);
  const finished = new Promise(resolve => { completed = resolve; });
  const start = await life.run({ kind: 'research', agentId: 'analyst' });
  assert.equal(start.activity.status, 'running');
  assert.equal(start.activity.agentId, 'analyst');
  assert.equal((await finished).activity.detail, 'Hazırdır');
  assert.equal(performed, 1);
  assert.equal(life.view().limits.overnightUsed, 1);
  now += 30 * 60 * 1000;
  await assert.rejects(life.run(), { code: 429 });
  const saved = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(saved.recent[0].status, 'done');
  assert.equal(saved.config.overnight, true);
});

test('server yenidən başlayanda yarımçıq fəaliyyət yenidən model çağırmır', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-heyat-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'life.json');
  await writeFile(file, JSON.stringify({
    config: { enabled: true, overnight: true },
    recent: [{ id: 'interrupted', at: seedClock, agentId: 'analyst', kind: 'research', status: 'running', mode: 'live' }],
  }));
  const life = createOfficeLife({
    file, mode: () => 'live', now: () => seedClock, candidates: () => roster, available: () => true,
    plan: () => ({ title: 'Araşdırma' }),
    perform: () => assert.fail('İş yenidən avtomatik icra olundu'),
    emit: () => {},
  });
  await life.init();
  assert.equal(life.view().running, false);
  assert.equal(life.view().recent[0].status, 'error');
  assert.match(life.view().recent[0].detail, /yarımçıq/);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).recent[0].status, 'error');
});

test('sosial növbədə agent lentə baxıb paylaşım, şərh və ya söhbət seçir', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-heyat-social-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const team = [{ id: 'copy', name: 'Kopirayter', dept: 'content' }, { id: 'analyst', name: 'Analitik', dept: 'perf' }];
  const events = [];
  const social = createSocial({ OUT: dir, TEAM: team, PERSONAS: {}, emit: event => events.push(event),
    isHired: id => team.some(agent => agent.id === id), hired: () => team.map(agent => agent.id), moodNow: () => 0.7,
    worldRules: () => '', mode: () => 'mock', llm: () => assert.fail('Demo model çağırdı') });
  await social.start(null, { auto: false });
  for (const [agentId, expected] of [['copy', 'post'], ['analyst', 'post'], ['copy', 'comment'], ['copy', 'chat']]) {
    const action = social.planActivity(agentId);
    assert.equal(action.type, expected);
    assert.equal((await social.performActivity(agentId, action)).origin, 'template');
  }
  await social.flush();
  assert.deepEqual(events.map(event => event.kind), ['post', 'post', 'comment', 'message']);
  assert.equal(social.feed()[0].comments[0].author, 'copy');
});

async function startServer(dir, env = {}) {
  const proc = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env, PORT: '0', MOCK: '1', MOCK_DELAY: '0', OUT_DIR: dir, PC_DIR: path.join(dir, 'pc'),
      MEMORY_DIR: path.join(dir, 'memory'), MEMORY_RUFLO: '0', BIRJA_URL: 'off', UPDATE_CHECK: '0',
      SOCIAL: '1', STUDY: '1', TALKS: '0', INITIATIVE: '0', OFFICE_LIFE_AUTO_DEMO: '0',
      ...env,
    },
  });
  let output = '';
  proc.stderr.on('data', bytes => { output += bytes; });
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { proc.kill(); reject(new Error(output)); }, 15000);
    proc.stdout.on('data', bytes => {
      output += bytes;
      const port = output.match(/http:\/\/localhost:(\d+)/)?.[1];
      if (port) { clearTimeout(timer); resolve(`http://127.0.0.1:${port}`); }
    });
    proc.once('error', error => { clearTimeout(timer); reject(error); });
    proc.once('exit', () => { clearTimeout(timer); reject(new Error(output)); });
  });
  return {
    request: async (data, endpoint = route) => {
      const res = await fetch(base + endpoint, data === undefined ? {} : {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
      });
      const value = res.headers.get('content-type')?.includes('application/json') ? await res.json() : await res.text();
      return { status: res.status, value };
    },
    stop: async () => {
      if (proc.exitCode === null && !proc.signalCode) { const exit = once(proc, 'exit'); proc.kill(); await exit; }
    },
  };
}

test('demo serveri brauzersiz Ulduzgram paylaşımı yaradır və növbəni restartdan sonra saxlayır', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-heyat-http-'));
  let server = await startServer(dir);
  t.after(async () => { await server.stop(); await rm(dir, { recursive: true, force: true }); });
  const { value: original } = await server.request();
  assert.equal(original.config.enabled, false);
  assert.equal(original.timeZone, 'Asia/Baku');
  assert.equal((await server.request({ action: 'configure', enabled: 'false' })).status, 400);
  assert.equal((await server.request({ action: 'configure', overnight: true })).value.config.overnight, true);
  const started = await server.request({ action: 'run', kind: 'social', agentId: 'copy' });
  assert.equal(started.status, 202);
  assert.equal(started.value.activity.kind, 'social');
  for (let i = 0; i < 80; i++) {
    const { value } = await server.request();
    if (value.recent[0].status !== 'running') break;
    await wait(25);
  }
  const { value: settled } = await server.request();
  assert.equal(settled.recent[0].status, 'done');
  assert.equal(settled.recent[0].origin, 'template');
  const { value: feed } = await server.request(undefined, '/api/social/feed');
  assert.equal(feed[0].author, 'copy');
  assert.equal(feed[0].text, settled.recent[0].detail);
  await server.stop();
  server = await startServer(dir);
  const { value: reopened } = await server.request();
  assert.equal(reopened.config.overnight, true);
  assert.equal(reopened.recent[0].id, settled.recent[0].id);
});

for (const [kind, expectedDirectory] of [['research', 'bacariqlar'], ['work', 'tapsiriqlar']]) {
  test(`server ${kind} fəaliyyətini davam etdirir və nəticə faylını saxlayır`, async t => {
    const dir = await mkdtemp(path.join(tmpdir(), 'ofis-heyat-http-'));
    const server = await startServer(dir);
    t.after(async () => { await server.stop(); await rm(dir, { recursive: true, force: true }); });
    const started = await server.request({ action: 'run', kind, agentId: 'copy' });
    assert.equal(started.status, 202);
    let result;
    for (let i = 0; i < 80; i++) {
      const { value } = await server.request();
      result = value.recent[0];
      if (result.status !== 'running') break;
      await wait(25);
    }
    assert.equal(result.status, 'done', result.detail);
    assert.match(result.file, new RegExp(`^${expectedDirectory}/`));
    assert.equal(result.origin, 'template');
    assert.ok(result.detail);
    const base = kind === 'research' ? path.join(dir, 'pc', 'copy') : dir;
    assert.ok((await readFile(path.join(base, result.file), 'utf8')).length > 50);
    if (kind === 'research') {
      const { value: journal } = await server.request(undefined, '/api/agent/inquiry?id=copy');
      assert.equal(journal.current.id, result.inquiryId);
      assert.equal(journal.current.opinion, result.opinion);
      assert.equal(journal.current.mode, 'demo');
      assert.deepEqual(journal.current.sources, []);
    }
  });
}

const report = {
  topic: 'Açılış cümləsi', question: 'Paylaşımda ilk cümlənin aydınlığını hansı üsulla müqayisə edim?',
  finding: 'Hər iki material anlaşıqlılığı yoxlamaq üçün mətni real tapşırıqla birlikdə təqdim edir.',
  opinion: 'Mən eyni mövzunun iki girişini ayrıca yoxlayardım.',
  followUp: 'Yoxlamada auditoriyanın əvvəlki biliyini necə nəzərə alım?', share: true,
  sources: [
    { url: 'https://www.w3.org/research-fixture', title: 'Sınaq mənbəyi 1', evidence: 'Compare the two statements using the same user task.' },
    { url: 'https://developers.google.com/research-fixture', title: 'Sınaq mənbəyi 2', evidence: 'Present each sample in a realistic context before measuring clarity.' },
  ],
};

test('canlı araşdırma yalnız oxunmuş mənbələrdəki sübutu qəbul edir və təkrar sualı dayandırır', () => {
  const receipts = new Map(report.sources.map(source => [source.url, { at: seedClock, text: 'Material:\n\n' + source.evidence }]));
  const output = JSON.stringify(report);
  const checked = validateInquiry(output, receipts);
  assert.equal(checked.sources[0].observedAt, seedClock);
  assert.throws(() => validateInquiry(output, receipts, [checked]), /eyni sualı/);
  const forged = { ...report, sources: [report.sources[0], { ...report.sources[1], evidence: 'This invented quote was never reported.' }] };
  assert.throws(() => validateInquiry(JSON.stringify(forged), receipts), /oxunmuş mənbə/);
  assert.throws(() => validateInquiry(output, new Map()), /oxunmuş mənbə/);
  for (const url of ['http://www.w3.org/x', 'https://127.0.0.1/a', 'https://host.local/a', 'https://docs.google.com/a?token=secret']) assert.equal(inquirySourceUrl(url), null);
  assert.equal(inquirySourceUrl(report.sources[0].url + '?utm_source=feed#chapter'), report.sources[0].url);
});

test('mənbəli araşdırma Claude alət qeydlərindən yaddaşa keçir və yalnız icazəli sosial növbədə dərc olunur', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-inquiry-http-'));
  const bin = path.join(dir, 'bin');
  await mkdir(bin);
  const fixture = `#!${process.execPath}\n` + `const args = process.argv.slice(2);\n` +
    `const send = value => console.log(JSON.stringify(value));\n` +
    `if (args.includes('--version')) { console.log('test-claude'); process.exit(0); }\n` +
    `if (args[0] === 'auth') { send({ loggedIn: true }); process.exit(0); }\n` +
    `const report = ${JSON.stringify(report)};\n` +
    `const tools = args[args.indexOf('--tools') + 1], system = args[args.indexOf('--system-prompt') + 1];\n` +
    `if (tools !== 'WebSearch,WebFetch') {\n` +
    `  const grounded = system.includes('Öz araşdırma jurnalından son qeyd.') && system.includes(report.opinion) && system.includes(report.sources[0].url);\n` +
    `  send({ type:'result', total_cost_usd:0.01, result:grounded ? report.opinion : 'Şəxsi araşdırma qeydi yoxdur.' }); process.exit(0);\n` +
    `}\n` +
    `if (args[args.indexOf('--max-turns') + 1] !== '10' || !(Number(args[args.indexOf('--max-budget-usd') + 1]) <= 0.8)) process.exit(8);\n` +
    `for (const [i, source] of report.sources.entries()) {\n` +
    `  send({ type:'assistant', message:{ content:[{type:'tool_use', name:'WebFetch', input:{url:source.url}, id:String(i)}] } });\n` +
    `  send({ type:'user', message:{ content:[{type:'tool_result', tool_use_id:String(i), content:[{type:'text', text:source.evidence}]}] } });\n` +
    `}\n` +
    `send({type:'result', total_cost_usd:0.04, result:JSON.stringify(report)});\n`;
  await writeFile(path.join(bin, 'claude'), fixture, { mode: 0o700 });
  const env = { PATH: bin, MOCK: '0', WEB: '1', STUDY_DAILY: '4', OFFICE_RESEARCH_MAX_USD: '0.8', COST_DAILY_USD: '10', COST_DAILY_CALLS: '100' };
  let server = await startServer(dir, env);
  t.after(async () => { await server.stop(); await rm(dir, { recursive: true, force: true }); });
  const endpoint = '/api/agent/inquiry?id=copy';
  const { value: initial } = await server.request(undefined, endpoint);
  assert.equal(initial.mode, 'live');
  assert.equal(initial.available, true);
  assert.equal(initial.current, null);
  await server.request({ action: 'configure', enabled: true, overnight: true, social: false });
  const research = await server.request({ action: 'run', kind: 'research', agentId: 'copy' });
  assert.equal(research.status, 202, JSON.stringify(research.value));
  for (let i = 0; i < 80 && (await server.request()).value.running; i++) await wait(25);
  const { value: state } = await server.request();
  const { value: journal } = await server.request(undefined, endpoint);
  assert.equal(state.recent[0].status, 'done', state.recent[0].detail);
  assert.equal(journal.current.id, state.recent[0].inquiryId);
  assert.equal(journal.current.opinion, report.opinion);
  assert.equal(journal.current.sources.length, 2);
  const { value: profile } = await server.request(undefined, '/api/agent?id=copy');
  assert.ok(profile.memories.some(memory => memory.kind === 'bilik' && memory.text.includes(report.opinion)));
  const message = 'Son araşdırmandan sonra fikrin nədir?';
  assert.equal((await server.request({ agentId: 'copy', message }, '/api/chat')).value, report.opinion);
  assert.equal((await server.request({ agentId: 'smm', message }, '/api/chat')).value, 'Şəxsi araşdırma qeydi yoxdur.');
  assert.equal((await server.request(undefined, '/api/social/feed')).value.length, 0);
  await wait(3000);
  assert.equal((await server.request({ action: 'run', kind: 'social', agentId: 'copy' })).status, 409);
  await server.request({ action: 'configure', social: true });
  const social = await server.request({ action: 'run', kind: 'social', agentId: 'copy' });
  assert.equal(social.status, 202, JSON.stringify(social.value));
  for (let i = 0; i < 80 && (await server.request()).value.running; i++) await wait(25);
  const { value: feed } = await server.request(undefined, '/api/social/feed');
  assert.equal(feed.length, 1);
  assert.equal(feed[0].inquiryId, journal.current.id);
  assert.equal(feed[0].mode, 'live');
  assert.ok(feed[0].text.includes(report.opinion));
  await server.stop();
  server = await startServer(dir, env);
  const { value: reopened } = await server.request(undefined, endpoint);
  assert.equal(reopened.current.postId, feed[0].id);
  assert.equal(reopened.current.publishedAt, feed[0].at);
  assert.equal(reopened.current.followUp, report.followUp);
});
