// Server API testləri: demo rejimdə (MOCK=1), Claude çağırılmadan.
//   npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PIPE, START_STAFF } from '../public/team.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function startServer(outDir, delay = 0, extra = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['server.mjs'], {
      cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, MOCK: '1', PORT: '0', OUT_DIR: outDir, MEMORY_DIR: path.join(outDir, 'yaddas'), PC_DIR: path.join(outDir, 'pc'), MOCK_DELAY: String(delay), MEMORY_RUFLO: '0', ...extra },
    });
    let out = '';
    const t = setTimeout(() => { p.kill(); reject(new Error('server başlamadı: ' + out)); }, 15000);
    p.stdout.on('data', d => {
      out += d; const m = out.match(/localhost:(\d+)/);
      if (m) { clearTimeout(t); resolve({ p, base: `http://127.0.0.1:${m[1]}`, stop: (signal = 'SIGKILL') => new Promise(r => { p.once('close', r); p.kill(signal); }) }); }
    });
    p.stderr.on('data', d => (out += d));
    p.on('error', reject);
  });
}

const post = (base, url, data, raw) => fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: raw ?? JSON.stringify(data) });
const brief = (name = 'Test kampaniyası') => ({
  name, objective: 'Mağazaya müraciətləri artırmaq', audience: 'Bakıdakı yeni müştərilər',
  channels: 'Instagram və e-poçt', deadline: '2027-03-01', materials: 'Brend bələdçisi',
});
const createDraft = async (base, name) => {
  const r = await post(base, '/api/campaign', { brief: brief(name) });
  assert.equal(r.status, 200);
  return r.json();
};
const approveDraft = (base, draft, acceptedMissing = draft.missing.map(p => p.agentId)) =>
  post(base, '/api/campaign/approve', { campaignId: draft.id, revision: draft.revision, acceptedMissing });

// SSE axınını oxuyur; pred(ev) true qaytaranda həmin hadisə ilə bitir.
async function waitEvent(base, pred, timeoutMs = 30000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(base + '/api/events', { signal: ac.signal });
    const dec = new TextDecoder(); let buf = '';
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true }); let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        if (!block.startsWith('data: ')) continue;
        const ev = JSON.parse(block.slice(6));
        if (pred(ev)) return ev;
      }
    }
    throw new Error('SSE bağlandı');
  } finally { clearTimeout(t); ac.abort(); }
}

const tmp = () => mkdtemp(path.join(tmpdir(), 'ofis-test-'));

test('health demo rejimi göstərir, yanlış sorğular rədd olunur', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    const h = await fetch(s.base + '/api/health').then(r => r.json());
    assert.equal(h.mode, 'mock');
    assert.equal((await post(s.base, '/api/task', null, '{yox')).status, 400);
    assert.equal((await post(s.base, '/api/task', { agentId: 'cmo', text: '' })).status, 400);
    assert.equal((await post(s.base, '/api/campaign/resume', { campaignId: 'yoxdur' })).status, 404);
    assert.equal((await fetch(s.base + '/api/output?f=../server.mjs')).status, 404);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('tapşırıq SSE ilə bitir və nəticə faylı yazılır', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    const done = waitEvent(s.base, ev => ev.type === 'job' && ev.phase === 'done');
    const r = await post(s.base, '/api/task', { agentId: 'cmo', text: 'Yeni il üçün slogan' });
    assert.equal(r.status, 200);
    const ev = await done;
    const md = await fetch(s.base + '/api/output?f=' + encodeURIComponent(ev.file)).then(r => r.text());
    assert.match(md, /Yeni il üçün slogan/);
    // yenidən qoşulan brauzer buraxdığı "done"-u snapshot-dan bərpa edə bilir
    const hello = await waitEvent(s.base, ev => ev.type === 'hello');
    const j = hello.jobs.find(x => x.jobId === ev.jobId);
    assert.equal(j?.status, 'done');
    assert.equal(j.file, ev.file);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('kampaniya təsdiqi gözləyir, çatışmayan mərhələlər açıq göstərilir', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    assert.equal((await post(s.base, '/api/campaign', { brief: { ...brief(), deadline: '2027-02-30' } })).status, 400);
    const draft = await createDraft(s.base);
    assert.equal(draft.status, 'draft');
    assert.equal(draft.steps.length, 0);
    assert.equal(draft.missing.length, 5);
    const hello = await waitEvent(s.base, ev => ev.type === 'hello');
    assert.equal(hello.campaign, null);
    assert.equal((await approveDraft(s.base, draft, [])).status, 409);
    const partial = waitEvent(s.base, ev => ev.type === 'campaign' && ev.phase === 'partial');
    assert.equal((await approveDraft(s.base, draft)).status, 200);
    assert.equal((await approveDraft(s.base, draft)).status, 409);
    await partial;
    const [c] = await fetch(s.base + '/api/campaigns').then(r => r.json());
    assert.equal(c.id, draft.id);
    assert.equal(c.status, 'partial');
    assert.equal(c.steps.length, PIPE.length);
    const [sub] = await readdir(path.join(dir, 'kampaniyalar'));
    const files = await readdir(path.join(dir, 'kampaniyalar', sub));
    assert.ok(files.includes('00-yarimciq-kampaniya.md') && files.includes('state.json'));
    assert.ok(!files.includes('00-tam-kampaniya.md'));
    const working = PIPE.filter(p => START_STAFF.includes(p.id)).length;
    assert.equal(files.filter(f => /^\d\d-/.test(f)).length, working + 1);
    assert.equal(c.steps.filter(x => x.file).length, working);
    assert.equal(c.steps.filter(x => x.skipped).length, PIPE.length - working);
    const result = await readFile(path.join(dir, c.file), 'utf8');
    assert.match(result, /Yarımçıq kampaniya/);
    assert.match(result, /müraciətləri artırmaq/);
    assert.equal((result.match(/Buraxılıb/g) || []).length, c.steps.filter(x => x.skipped).length);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('qaralama restartdan sonra qalır və yalnız son brif versiyası təsdiqlənir', async () => {
  const dir = await tmp();
  let s = await startServer(dir);
  try {
    const first = await createDraft(s.base);
    await s.stop();
    s = null;
    s = await startServer(dir);
    const [saved] = await fetch(s.base + '/api/campaigns').then(r => r.json());
    assert.equal(saved.id, first.id);
    assert.equal(saved.approvedAt, undefined);
    for (const { agentId } of saved.missing) assert.equal((await post(s.base, '/api/staff/hire', { id: agentId })).status, 200);
    const revised = await post(s.base, '/api/campaign', { campaignId: saved.id, revision: saved.revision, brief: brief('Yenilənmiş kampaniya') }).then(r => r.json());
    assert.equal(revised.revision, first.revision + 1);
    assert.equal(revised.missing.length, 0);
    assert.equal((await approveDraft(s.base, first, [])).status, 409);
    const done = waitEvent(s.base, ev => ev.type === 'campaign' && ev.phase === 'done');
    assert.equal((await approveDraft(s.base, revised)).status, 200);
    await done;
    const [campaign] = await fetch(s.base + '/api/campaigns').then(r => r.json());
    assert.equal(campaign.status, 'done');
    assert.equal(campaign.steps.filter(p => p.file).length, PIPE.length);
    assert.ok(campaign.approvedAt);
    assert.match(campaign.file, /00-tam-kampaniya\.md$/);
  } finally { if (s) await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('əvvəldən saxlanmış buraxılmış mərhələlər də yarımçıq status alır', async () => {
  const dir = await tmp();
  const folder = path.join(dir, 'kampaniyalar', 'kohne');
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'state.json'), JSON.stringify({
    id: 'kohne', dir: 'kohne', name: 'Köhnə kampaniya', status: 'done', step: PIPE.length,
    steps: PIPE.map(step => ({ agentId: step.id, file: START_STAFF.includes(step.id) ? step.id + '.md' : null })),
  }));
  await writeFile(path.join(folder, '00-tam-kampaniya.md'), '# Əvvəldən saxlanmış sənəd\n');
  await writeFile(path.join(dir, 'hadise.jsonl'), JSON.stringify({ t: Date.now(), type: 'campaign', phase: 'done', campaignId: 'kohne' }) + '\n');
  const s = await startServer(dir);
  try {
    const [campaign] = await fetch(s.base + '/api/campaigns').then(r => r.json());
    assert.equal(campaign.status, 'partial');
    assert.equal(campaign.steps.filter(step => step.skipped).length, 5);
    assert.match(campaign.file, /00-tam-kampaniya\.md$/); // Diskdəki əvvəlki fayl adı qüvvədə qalır.
    const [output] = await fetch(s.base + '/api/outputs').then(r => r.json());
    assert.equal(output.status, 'partial');
    const [event] = await fetch(s.base + '/api/log?type=campaign').then(r => r.json());
    assert.equal(event.phase, 'partial');
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('server dayansa kampaniya yarımçıq qalır və qaldığı addımdan davam edir', async () => {
  const dir = await tmp();
  let s = await startServer(dir, 15, { MAX_ACTIVE_CAMPAIGNS: '1' });
  let campaignId;
  try {
    const draft = await createDraft(s.base, 'Novruz 2027');
    const twoDone = waitEvent(s.base, ev => ev.type === 'campaign' && ev.phase === 'step-done' && ev.step === 1);
    await approveDraft(s.base, draft);
    campaignId = draft.id;
    const second = await createDraft(s.base, 'İkinci');
    assert.equal((await approveDraft(s.base, second)).status, 409, 'iki qaralama mümkündür, eyni anda iki aktiv kampaniya işləyə bilməz');
    await twoDone;
    // yenidən qoşulan brauzer gedən kampaniyanı görür
    const hello = await waitEvent(s.base, ev => ev.type === 'hello');
    assert.equal(hello.campaign?.id, campaignId);
    assert.ok(hello.campaign.steps.length >= 2);
  } finally { await s.stop(); }

  s = await startServer(dir, 0);
  try {
    const c = await fetch(s.base + '/api/campaigns').then(r => r.json()).then(list => list.find(item => item.id === campaignId));
    assert.equal(c.id, campaignId);
    assert.equal(c.status, 'interrupted');
    const from = c.steps.length;
    assert.ok(from >= 2 && from < PIPE.length);

    const start = waitEvent(s.base, ev => ev.type === 'campaign' && ev.phase === 'start');
    const done = waitEvent(s.base, ev => ev.type === 'campaign' && ev.phase === 'partial');
    const r = await post(s.base, '/api/campaign/resume', { campaignId }).then(r => r.json());
    assert.equal(r.from, from);
    const st = await start;
    assert.equal(st.from, from);
    assert.equal(st.done.length, from);
    await done;
    const after = await fetch(s.base + '/api/campaigns').then(r => r.json()).then(list => list.find(item => item.id === campaignId));
    assert.equal(after.status, 'partial');
    assert.equal(after.steps.length, PIPE.length);
    const folder = (await readdir(path.join(dir, 'kampaniyalar'))).find(name => name.endsWith('_' + campaignId));
    const state = JSON.parse(await readFile(path.join(dir, 'kampaniyalar', folder, 'state.json'), 'utf8'));
    assert.equal(state.status, 'partial');
    assert.equal((await post(s.base, '/api/campaign/resume', { campaignId })).status, 409, 'bitmiş kampaniya davam etdirilmir');
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('KPI: hesabat yoxdursa boşdur, CSV qalıcıdır, səhv fayl əvvəlki hesabatı əvəz etmir', async () => {
  const dir = await tmp();
  const upload = (base, csv) => fetch(base + '/api/kpi', { method: 'POST', headers: { 'content-type': 'text/csv' }, body: csv });
  const get = base => fetch(base + '/api/kpi').then(r => r.json()).then(data => data.report);
  let s = await startServer(dir);
  try {
    assert.equal(await get(s.base), null);
    const header = await fetch(s.base + '/api/kpi/template').then(r => r.text());
    assert.equal(header, 'source,period_start,period_end,reach,visits,inquiries,conversions,cost,revenue,currency\n');
    const update = waitEvent(s.base, ev => ev.type === 'kpi' && ev.phase === 'imported');
    const response = await upload(s.base, header + '"Mağaza, Bakı",2027-02-01,2027-02-07,800,1000,25,10,12.50,50,AZN\n');
    assert.equal(response.status, 200);
    const { report } = await response.json();
    assert.deepEqual((await update).report, report);
    assert.equal(report.source, 'Mağaza, Bakı');
    assert.equal(report.periodEnd, '2027-02-07');
    assert.equal(report.metrics.inquiries, 25);
    assert.equal(report.metrics.conversions, 10);
    assert.equal(report.metrics.cost, 12.5);
    assert.equal((await upload(s.base, header + 'Səhv,2027-02-30,2027-03-02,100,,,,,,\n')).status, 400);
    assert.deepEqual(await get(s.base), report);
    await s.stop();
    s = null;
    s = await startServer(dir);
    assert.deepEqual(await get(s.base), report);
    const next = await upload(s.base, '\uFEFFsource;period_start;period_end;visits;inquiries;cost;revenue;currency\r\nHesabat;2027-02-08;2027-02-09;0;0;0;5,25;AZN\r\n');
    assert.equal(next.status, 200);
    const { metrics } = await get(s.base);
    assert.equal(metrics.revenue, 5.25);
    assert.equal(metrics.cost, 0);
    assert.equal(metrics.conversions, null);
    assert.equal(metrics.reach, null);
  } finally { if (s) await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('KPI tarixçəsi çoxsətirlidir, kampaniyaya bağlanır və naməlum valyutanı qəbul etmir', async () => {
  const dir = await tmp();
  const s = await startServer(dir);
  try {
    const campaign = await createDraft(s.base);
    const send = csv => fetch(s.base + '/api/kpi?campaignId=' + campaign.id, {
      method: 'POST', headers: { 'content-type': 'text/csv' }, body: csv,
    });
    const header = 'source,period_start,period_end,revenue,currency\n';
    const row = 'CRM,2027-02-01,2027-02-07,120.50,AZN\n';
    const first = await send(header + row + 'CRM,2027-02-08,2027-02-14,-10.25,AZN\n');
    assert.equal(first.status, 200);
    assert.equal((await first.json()).imported, 2);
    assert.equal((await send(header + row.replace('AZN', 'ZZZ'))).status, 400);
    const data = await fetch(s.base + '/api/kpi?campaignId=' + campaign.id).then(r => r.json());
    assert.equal(data.total, 2);
    assert.deepEqual(data.reports.map(r => r.metrics.revenue), [-10.25, 120.5]);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('fərdi kampaniya planı əvəzedici işçi ilə icra olunur və mərhələ təsdiqini gözləyir', async () => {
  const dir = await tmp();
  const s = await startServer(dir);
  try {
    const plan = [{ key: 'motion', agentId: 'designer' }, { key: 'composer', agentId: 'copy' }];
    const draft = await post(s.base, '/api/campaign', { brief: brief(), plan, pauseForReview: true }).then(r => r.json());
    assert.equal(draft.total, 2);
    assert.equal(draft.missing.length, 0);
    const review = waitEvent(s.base, e => e.type === 'campaign' && e.phase === 'review');
    assert.equal((await approveDraft(s.base, draft)).status, 200);
    const motion = (await review).summary;
    assert.equal(motion.steps[0].agentId, 'designer');
    assert.equal(motion.steps[0].asset.kind, 'motion');
    const assetUrl = s.base + '/api/campaign/asset?id=' + draft.id;
    const sequence = await fetch(assetUrl + '&step=0').then(r => r.json());
    assert.equal(sequence.frames.length, 2);
    const control = (action, step) => post(s.base, '/api/campaign/control', { campaignId: draft.id, action, step });
    const next = waitEvent(s.base, e => e.type === 'campaign' && e.phase === 'review' && e.summary.step === 1);
    assert.equal((await control('accept', 0)).status, 200);
    const audio = (await next).summary;
    assert.equal(audio.steps[0].review, 'accepted');
    assert.equal(audio.steps[1].asset.kind, 'audio');
    const wave = Buffer.from(await fetch(assetUrl + '&step=1').then(r => r.arrayBuffer()));
    assert.equal(wave.subarray(0, 4).toString(), 'RIFF');
    const done = waitEvent(s.base, e => e.type === 'campaign' && e.phase === 'done');
    assert.equal((await control('accept', 1)).status, 200);
    await done;
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('söndürülmüş Ulduzgram tarixçəni saxlayır və işə qəbul üçün mesaj yazmır', async () => {
  const dir = await tmp();
  const file = path.join(dir, 'sosial.json');
  const saved = { posts: [{ id: 'history', author: 'cmo', text: 'Saxlanılan paylaşım', comments: [], likes: [] }], chats: {}, stats: {} };
  await writeFile(file, JSON.stringify(saved));
  const s = await startServer(dir, 0, { SOCIAL: '0' });
  try {
    const feed = await fetch(s.base + '/api/social/feed').then(r => r.json());
    assert.equal(feed[0].id, 'history');
    assert.equal((await post(s.base, '/api/staff/hire', { id: 'junior' })).status, 200);
    assert.deepEqual(await fetch(s.base + '/api/social/chats').then(r => r.json()), []);
  } finally { await s.stop('SIGTERM'); }
  try { assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), saved); }
  finally { await rm(dir, { recursive: true, force: true }); }
});

test('silinmiş əlavə işçinin id-si və yaddaşı restartdan sonra təkrar istifadə edilmir', async () => {
  const dir = await tmp();
  const member = name => ({ name, role: 'Kontent strateqi', dept: 'lead', gender: 'f' });
  const setup = (s, extra) => post(s.base, '/api/setup', { version: 1, done: true, extra }).then(r => r.json());
  let s = await startServer(dir, 0, { SOCIAL: '0' });
  try {
    const first = (await setup(s, [member('Ayla')])).config.extra[0].id;
    assert.equal((await post(s.base, '/api/staff/hire', { id: first })).status, 200);
    await setup(s, []);
    await s.stop('SIGTERM');
    s = null;
    s = await startServer(dir, 0, { SOCIAL: '0' });
    const second = (await setup(s, [{ ...member('Aysu'), id: first }])).config.extra[0].id;
    assert.notEqual(second, first);
    assert.equal((await fetch(s.base + '/api/agent?id=' + first)).status, 404);
    const memory = await fetch(s.base + '/api/agent?id=' + second).then(r => r.json());
    assert.equal(memory.count, 0);
  } finally { if (s) await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('yarımçıq fərdi tapşırıq restartdan sonra təkrar başlana bilir', async () => {
  const dir = await tmp();
  let s = await startServer(dir, 200);
  try {
    const created = await post(s.base, '/api/task', { agentId: 'copy', text: 'Saxlanılan sınaq işi' }).then(r => r.json());
    await s.stop();
    s = null;
    s = await startServer(dir);
    const saved = await fetch(s.base + '/api/tasks').then(r => r.json());
    assert.equal(saved.find(task => task.id === created.jobId)?.status, 'interrupted');
    const done = waitEvent(s.base, event => event.type === 'job' && event.phase === 'done');
    const retried = await post(s.base, '/api/task/retry', { id: created.jobId }).then(r => r.json());
    assert.notEqual(retried.jobId, created.jobId);
    assert.equal((await done).jobId, retried.jobId);
    const repeated = await post(s.base, '/api/task/retry', { id: created.jobId }).then(r => r.json());
    assert.equal(repeated.jobId, retried.jobId);
  } finally { if (s) await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('iki kampaniya paralel işləyir və fasilə yalnız seçilmiş işi dayandırır', async () => {
  const dir = await tmp();
  const s = await startServer(dir, 150);
  try {
    const a = await createDraft(s.base, 'Birinci sınaq'), b = await createDraft(s.base, 'İkinci sınaq');
    assert.equal((await approveDraft(s.base, a)).status, 200);
    assert.equal((await approveDraft(s.base, b)).status, 200);
    const hello = await waitEvent(s.base, event => event.type === 'hello');
    assert.deepEqual(hello.campaigns.map(campaign => campaign.id).sort(), [a.id, b.id].sort());
    const state = await post(s.base, '/api/campaign/control', { campaignId: a.id, action: 'pause' }).then(r => r.json());
    assert.equal(state.status, 'paused');
    const list = await fetch(s.base + '/api/campaigns').then(r => r.json());
    assert.equal(list.find(campaign => campaign.id === b.id)?.status, 'running');
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('kompüter: tapşırıq personajın qovluğunda fayl yaradır, monitor jurnalı yazılır, qovluqdan çıxmaq olmur', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    const events = [];
    const done = waitEvent(s.base, ev => { if (ev.type === 'pc') events.push(ev); return ev.type === 'job' && ev.phase === 'done'; });
    await post(s.base, '/api/staff/hire', { id: 'analyst' });
    await post(s.base, '/api/task', { agentId: 'analyst', text: 'Aylıq ROMI hesabatı' });
    await done;
    assert.ok(events.some(e => e.agentId === 'analyst' && e.kind === 'cmd'), 'terminal əmri jurnala düşür');
    assert.ok(events.some(e => e.kind === 'file' && /isler\/.*romi.*\.md/.test(e.text)), 'fayl yazılır: ' + events.map(e => e.text).join(' | '));

    const info = await fetch(s.base + '/api/pc?id=analyst').then(r => r.json());
    assert.equal(info.engine, 'codex');
    assert.equal(info.runs, 'claude', 'CODEX=1 olmadan Codex personajı da Claude ilə işləyir');
    const file = info.files.find(f => /romi/.test(f.f));
    assert.ok(file, 'fayl siyahıda var');
    assert.ok(info.log.some(l => l.kind === 'file'));

    const r = await fetch(s.base + `/api/pc/file?id=analyst&f=${encodeURIComponent(file.f)}`).then(r => r.json());
    assert.match(r.text, /Aylıq ROMI hesabatı/);

    // qovluqdan çıxış: ../, mütləq yol, simlink — hamısı 404
    await symlink('/etc/hosts', path.join(dir, 'pc', 'analyst', 'qacis'));
    for (const f of ['../cmo/README.txt', '/etc/hosts', 'qacis', '']) {
      assert.equal((await fetch(s.base + `/api/pc/file?id=analyst&f=${encodeURIComponent(f)}`)).status, 404, f);
    }
    assert.equal((await fetch(s.base + '/api/pc?id=yoxdur')).status, 404);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('heyət: kiçik başlayır, işə götürmək və çıxarmaq; işləməyənə tapşırıq verilmir', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    let st = await fetch(s.base + '/api/staff').then(r => r.json());
    assert.equal(st.edition, 'private');
    assert.deepEqual(st.hired, START_STAFF);
    assert.ok(st.candidates.includes('analyst') && st.candidates.includes('seo'));
    assert.equal((await post(s.base, '/api/task', { agentId: 'analyst', text: 'ROMI' })).status, 409, 'işə götürülməyənə tapşırıq olmaz');
    assert.equal((await post(s.base, '/api/chat', { agentId: 'analyst', message: 'salam' })).status, 409);

    assert.equal((await post(s.base, '/api/staff/hire', { id: 'analyst' })).status, 200);
    assert.equal((await post(s.base, '/api/staff/hire', { id: 'analyst' })).status, 409);
    assert.equal((await post(s.base, '/api/task', { agentId: 'analyst', text: 'ROMI' })).status, 200);

    assert.equal((await post(s.base, '/api/staff/fire', { id: 'cmo' })).status, 409, 'direktoru çıxarmaq olmaz');
    st = await post(s.base, '/api/staff/fire', { id: 'copy' }).then(r => r.json());
    assert.ok(!st.hired.includes('copy') && st.candidates.includes('copy'));
    assert.equal(st.left.at(-1).id, 'copy');
  } finally { await s.stop(); }
  // vəziyyət diskdə qalır
  const s2 = await startServer(dir);
  try {
    const st = await fetch(s2.base + '/api/staff').then(r => r.json());
    assert.ok(st.hired.includes('analyst') && !st.hired.includes('copy'));
  } finally { await s2.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('əhval, təcrübə kitabı, səviyyə və yenidən işə götürmə', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    let st = await fetch(s.base + '/api/staff').then(r => r.json());
    assert.equal(st.mood.copy.label, 'normal');
    assert.equal(st.exp.copy.level, 'yeni');

    // iş bitəndə təcrübə artır və kitaba düşür
    const done = waitEvent(s.base, ev => ev.type === 'job' && ev.phase === 'done');
    await post(s.base, '/api/task', { agentId: 'copy', text: 'Novruz sloqanı' });
    await done;
    st = await fetch(s.base + '/api/staff').then(r => r.json());
    assert.equal(st.exp.copy.n, 1);
    const book = await fetch(s.base + '/api/experience').then(r => r.json());
    assert.equal(book[0].agentId, 'copy'); assert.match(book[0].task, /Novruz/);

    // çıxarmaq hamının əhvalını düşürür, dostlarınkını daha çox
    st = await post(s.base, '/api/staff/fire', { id: 'copy' }).then(r => r.json());
    assert.ok(st.mood.smm.v < 0.6, 'komanda narahatdır');
    assert.ok(st.mood.artdir.v < st.mood.smm.v, 'Leyla Muradın yaxın dostudur, daha çox sarsılır');
    assert.ok(st.past.includes('copy'));

    // geri götürülən küskün başlayır
    st = await post(s.base, '/api/staff/hire', { id: 'copy' }).then(r => r.json());
    assert.ok(st.mood.copy.v < 0.6);
    assert.equal(st.exp.copy.n, 1, 'təcrübə itmir');
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

import http from 'node:http';
const rawGet = (base, p, headers = {}) => new Promise((res, rej) => {
  const u = new URL(base + p);
  http.get({ host: u.hostname, port: u.port, path: u.pathname, headers }, r => { let b = ''; r.on('data', d => (b += d)); r.on('end', () => res({ status: r.statusCode, body: b })); }).on('error', rej);
});
const rawCookie = (url, headers = {}) => new Promise((resolve, reject) => {
  const target = new URL(url);
  const req = http.request({ hostname: target.hostname, port: target.port, path: target.pathname + target.search, headers }, res => {
    res.resume();
    const cookies = res.headers['set-cookie'] || [];
    resolve(Array.isArray(cookies) ? cookies.join('; ') : String(cookies || ''));
  });
  req.on('error', reject);
  req.end();
});

test('sosial şəbəkə: işə götürmə yazışma yaradır, hesabat; internetdən yalnız şifrə ilə və yalnız sosial', async () => {
  const dir = await tmp(); const s = await startServer(dir, 0, { SOCIAL_TICK: '3600', SOCIAL_PASSWORD: 'gizli' });
  try {
    await post(s.base, '/api/staff/hire', { id: 'analyst' });
    await new Promise(r => setTimeout(r, 300));
    const chats = await fetch(s.base + '/api/social/chats').then(r => r.json());
    const ofis = chats.find(c => c.id === 'ofis');
    assert.ok(ofis && ofis.count >= 1, 'Ofis qrupunda salamlama mesajı');
    const rep = await fetch(s.base + '/api/social/report').then(r => r.json());
    assert.ok(rep.people.some(p => p.total.messages >= 1));
    assert.equal(rep.usage.llmLastHour, 0, 'demo rejimdə model çağırılmır');

    const ext = { host: 'ulduz.trycloudflare.com' };
    assert.equal((await rawGet(s.base, '/api/social/feed', ext)).status, 401, 'şifrəsiz bağlı');
    const auth = { ...ext, authorization: 'Basic ' + Buffer.from('rehber:gizli').toString('base64') };
    assert.equal((await rawGet(s.base, '/api/social/feed', auth)).status, 200);
    assert.equal((await rawGet(s.base, '/sosial.html', auth)).status, 200);
    assert.equal((await rawGet(s.base, '/api/staff', auth)).status, 403, 'ofisin idarəsi internetdən bağlıdır');
    assert.equal((await rawGet(s.base, '/index.html', auth)).status, 403);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('ortaq arxiv: tapşırıq Drive/Canva materialı ilə gedir, DOCS=0 olanda rədd olunur', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    const started = waitEvent(s.base, ev => ev.type === 'job' && ev.phase === 'start');
    const done = waitEvent(s.base, ev => ev.type === 'job' && ev.phase === 'done');
    const r = await post(s.base, '/api/task', { agentId: 'cmo', text: 'Brend qaydalarına görə post', docs: true });
    assert.equal(r.status, 200);
    assert.equal((await started).docs, true);
    await done;
    assert.ok((await fetch(s.base + '/api/health').then(r => r.json())).docs > 0);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
  const dir2 = await tmp(); const s2 = await startServer(dir2, 0, { DOCS: '0' });
  try {
    assert.equal((await post(s2.base, '/api/task', { agentId: 'cmo', text: 'x', docs: true })).status, 409);
    assert.equal((await post(s2.base, '/api/task', { agentId: 'cmo', text: 'x' })).status, 200);
  } finally { await s2.stop(); await rm(dir2, { recursive: true, force: true }); }
});

test('yaddaş: eyni anda yazılan xatirələr ayrı açar alır', async () => {
  const { createMemory } = await import('../memory.mjs');
  const dir = await tmp();
  try {
    const m = createMemory(dir, path.join(dir, 'yaddas')); // dir-də ruflo yoxdur: yalnız JSONL
    await m.init();
    await Promise.all([m.remember('cmo', 'bir'), m.remember('cmo', 'iki'), m.remember('cmo', 'üç')]);
    const items = await m.recent('cmo', 10);
    assert.equal(items.length, 3);
    assert.equal(new Set(items.map(x => x.id)).size, 3);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('geri bildiriş: qəbul əhvalı qaldırır, yenidən et iradla yeni variant başladır, marşrut öyrənir, irad ortaq yaddaşa düşür', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    const done1 = waitEvent(s.base, ev => ev.type === 'job' && ev.phase === 'done' && ev.agentId === 'copy');
    await post(s.base, '/api/task', { agentId: 'copy', text: 'Yeni il üçün slogan' });
    const f1 = (await done1).file;
    assert.equal((await fetch(s.base + '/api/rating?f=' + encodeURIComponent(f1)).then(r => r.json())).rateable, true);
    const before = (await fetch(s.base + '/api/route?text=' + encodeURIComponent('slogan yaz')).then(r => r.json())).find(x => x.id === 'copy').score;

    const redoDone = waitEvent(s.base, ev => ev.type === 'job' && ev.phase === 'done' && ev.agentId === 'copy' && /_duzelis/.test(ev.file || ''));
    const r = await post(s.base, '/api/feedback', { file: f1, verdict: 'redo', note: 'Çox uzundur, qısa yaz' }).then(r => r.json());
    assert.ok(r.jobId, 'yeni variant başlayır');
    assert.equal((await post(s.base, '/api/feedback', { file: f1, verdict: 'ok' })).status, 409, 'iki dəfə qiymət olmur');
    const f2 = (await redoDone).file;
    const after = (await fetch(s.base + '/api/route?text=' + encodeURIComponent('slogan yaz')).then(r => r.json())).find(x => x.id === 'copy').score;
    assert.ok(after < before, 'geri qaytarılan iş marşrut balını endirir');

    assert.equal((await post(s.base, '/api/feedback', { file: f2, verdict: 'ok', note: 'Belə yaxşıdır' })).status, 200);
    const shared = await fetch(s.base + '/api/shared').then(r => r.json());
    assert.ok(shared.some(x => /qısa yaz/.test(x.text) && x.stage === 'is'), 'irad ortaq yaddaşda daimi qalır');
    const mem = await fetch(s.base + '/api/agent?id=copy').then(r => r.json());
    assert.ok(mem.memories.some(m => /geri qaytardı/.test(m.text) && m.stage === 'is'));
    assert.equal((await post(s.base, '/api/feedback', { file: 'yoxdur.md', verdict: 'ok' })).status, 404);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('komanda tapşırığı: bölünür, hissələr paralel gedir, rəhbər birləşdirir', async () => {
  const dir = await tmp(); const s = await startServer(dir); let stopped = false;
  try {
    const done = waitEvent(s.base, ev => ev.type === 'team' && (ev.phase === 'done' || ev.phase === 'error'), 60000);
    const r = await post(s.base, '/api/team', { text: 'Yay kampaniyası üçün Instagram post və slogan' }).then(r => r.json());
    assert.equal(r.lead, 'cmo');
    const ev = await done;
    assert.equal(ev.phase, 'done', ev.error);
    assert.ok(ev.parts.length >= 2 && ev.parts.every(p => p.agentId !== 'cmo' && p.file));
    const md = await fetch(s.base + '/api/output?f=' + encodeURIComponent(ev.file)).then(r => r.text());
    assert.match(md, /Marketinq Direktoru/);
    assert.match(md, /Yay kampaniyası üçün Instagram post və slogan/);
    assert.equal((await fetch(s.base + '/api/rating?f=' + encodeURIComponent(ev.file)).then(r => r.json())).rateable, true);

    // bir hissə geri qaytarılır → yeni variant → yekun avtomatik yenidən birləşdirilir
    const again = waitEvent(s.base, e => e.type === 'team' && e.teamId === r.teamId && e.phase === 'done' && e.again, 60000);
    const part = ev.parts[0];
    assert.equal((await post(s.base, '/api/feedback', { file: part.file, verdict: 'redo', note: 'Daha qısa' })).status, 200);
    const ev2 = await again;
    assert.notEqual(ev2.file, ev.file, 'yeni yekun faylı');
    assert.ok(ev2.parts.find(p => p.agentId === part.agentId).file !== part.file, 'yekunda yenilənmiş hissə');
    const teams = await fetch(s.base + '/api/teams').then(r => r.json());
    assert.equal(teams[0].file, ev2.file);
    stopped = true; await s.stop();
    // server yenidən açılır: komanda işi paneldə qalır
    const s2 = await startServer(dir);
    try {
      const back = await fetch(s2.base + '/api/teams').then(r => r.json());
      assert.equal(back[0].id, r.teamId);
      assert.equal(back[0].status, 'done');
      assert.equal(back[0].file, ev2.file);
      assert.ok(back[0].parts.length >= 2 && back[0].parts.every(p => p.status === 'done'));
    } finally { await s2.stop(); }
  } finally { if (!stopped) await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

const rawReq = (base, method, p, headers = {}, data = '') => new Promise((res, rej) => {
  const u = new URL(base + p);
  const r = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: { ...(data ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } },
    x => { let b = ''; x.on('data', d => (b += d)); x.on('end', () => res({ status: x.statusCode, body: b, headers: x.headers })); });
  r.on('error', rej); r.end(data);
});

test('təhlükəsizlik: başqa saytdan POST rədd olunur, yerli və Origin-siz sorğu keçir', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    const j = { 'content-type': 'application/json' }, d = JSON.stringify({ agentId: 'copy', text: 'Sınaq' });
    assert.equal((await rawReq(s.base, 'POST', '/api/task', { ...j, origin: 'https://pis-sayt.example' }, d)).status, 403, 'kənar Origin');
    assert.equal((await rawReq(s.base, 'POST', '/api/task', { 'content-type': 'text/plain', origin: 'https://pis-sayt.example' }, d)).status, 403, 'text/plain ilə də');
    assert.equal((await rawReq(s.base, 'POST', '/api/task', { ...j, 'sec-fetch-site': 'cross-site' }, d)).status, 403, 'Sec-Fetch-Site');
    assert.equal((await rawReq(s.base, 'POST', '/api/task', { ...j, origin: s.base }, d)).status, 200, 'öz səhifəmiz');
    assert.equal((await rawReq(s.base, 'POST', '/api/task', j, d)).status, 200, 'brauzer olmayan müştəri');
    // başlıqlar
    const r = await rawReq(s.base, 'GET', '/', {});
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.headers['x-frame-options'], 'DENY');
    assert.match(r.headers['content-security-policy'], /frame-ancestors 'none'/);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('təhlükəsizlik: tunel başlığı olan sorğu "localhost" Host ilə də uzaq sayılır; şifrə cəhdi məhdudlaşır', async () => {
  const dir = await tmp(); const s = await startServer(dir, 0, { SOCIAL_TICK: '3600', SOCIAL_PASSWORD: 'gizli' });
  try {
    // tunel Host-u localhost-a çevirir, amma öz başlığını əlavə edir
    for (const h of ['cf-connecting-ip', 'x-forwarded-for', 'x-real-ip']) {
      assert.equal((await rawGet(s.base, '/api/staff', { [h]: '203.0.113.7' })).status, 401, `${h} ilə şifrəsiz`);
    }
    const good = 'Basic ' + Buffer.from('rehber:gizli').toString('base64');
    assert.equal((await rawGet(s.base, '/api/staff', { 'x-forwarded-for': '203.0.113.7', authorization: good })).status, 403, 'şifrə ilə də ofis idarəsi bağlıdır');
    assert.equal((await rawGet(s.base, '/api/social/feed', { 'x-forwarded-for': '203.0.113.7', authorization: good })).status, 200);
    // 5 yanlış cəhddən sonra düzgün şifrə də müvəqqəti bloklanır
    const bad = 'Basic ' + Buffer.from('rehber:yanlis').toString('base64');
    for (let i = 0; i < 5; i++) assert.equal((await rawGet(s.base, '/api/social/feed', { 'cf-connecting-ip': '198.51.100.9', authorization: bad })).status, 401);
    const blocked = await rawGet(s.base, '/api/social/feed', { 'cf-connecting-ip': '198.51.100.9', authorization: good });
    assert.equal(blocked.status, 429);
    // başqa ünvana təsir etmir
    assert.equal((await rawGet(s.base, '/api/social/feed', { 'cf-connecting-ip': '198.51.100.10', authorization: good })).status, 200);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('etibarlılıq: böyük sorğu 413, səhv ünvan kodlaması 400, Azərbaycan hərfləri bölünmür', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    const j = { 'content-type': 'application/json' };
    assert.equal((await rawReq(s.base, 'POST', '/api/task', j, JSON.stringify({ agentId: 'copy', text: 'ə'.repeat(70000) }))).status, 413);
    assert.equal((await rawReq(s.base, 'GET', '/%E0%A4%A', {})).status, 400);
    // bədən iki hissəyə bölünür və kəsik çoxbaytlı hərfin ortasına düşür: mətn pozulmamalıdır
    const text = 'şəhər çəkilişi ğüöıç'.repeat(5), buf = Buffer.from(JSON.stringify({ agentId: 'copy', text })), cut = buf.indexOf(Buffer.from('ə')) + 1;
    const ok = await new Promise((res, rej) => {
      const u = new URL(s.base);
      const r = http.request({ host: u.hostname, port: u.port, path: '/api/task', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': buf.length } },
        x => { let b = ''; x.on('data', d => (b += d)); x.on('end', () => res({ status: x.statusCode, body: b })); });
      r.on('error', rej); r.write(buf.subarray(0, cut)); setTimeout(() => r.end(buf.subarray(cut)), 60);
    });
    assert.equal(ok.status, 200, ok.body);
    const job = JSON.parse(ok.body).jobId;
    const hello = await waitEvent(s.base, ev => ev.type === 'hello', 10000);
    assert.equal(hello.jobs.find(x => x.jobId === job)?.text, text, 'mətn bayt kəsilməsindən sonra eynidir');
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('etibarlılıq: korlanmış jsonl sətri yalnız özünü atır, qalan yaddaş və iş izi itmir', async () => {
  const dir = await tmp();
  const { mkdir, writeFile } = await import('node:fs/promises');
  await mkdir(path.join(dir, 'yaddas'), { recursive: true });
  const good = (t, text) => JSON.stringify({ t, id: `${t}-0`, kind: 'is', cls: 'is', text });
  await writeFile(path.join(dir, 'yaddas', 'copy.jsonl'), [good(1000, 'Birinci iş'), '{"t":1001,"kind":"is","te', good(1002, 'Üçüncü iş')].join('\n') + '\n');
  await writeFile(path.join(dir, 'isler.jsonl'), [JSON.stringify({ file: 'tapsiriqlar/a.md', agentId: 'copy', text: 'A', at: 1 }), '{pozulub', JSON.stringify({ file: 'tapsiriqlar/b.md', agentId: 'copy', text: 'B', at: 2 })].join('\n') + '\n');
  const s = await startServer(dir);
  try {
    const a = await fetch(s.base + '/api/agent?id=copy').then(r => r.json());
    const texts = (a.memories || []).map(m => m.text);
    assert.ok(texts.includes('Birinci iş') && texts.includes('Üçüncü iş'), 'sağlam sətirlər qalıb: ' + JSON.stringify(texts));
    assert.equal((await fetch(s.base + '/api/rating?f=' + encodeURIComponent('tapsiriqlar/b.md')).then(r => r.status)), 200, 'pozuntudan sonrakı iş izi yüklənib');
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('söndürmə: SIGTERM heyəti və yaddaşı yazıb təmiz çıxır', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  await post(s.base, '/api/staff/hire', { id: 'analyst' });
  const code = await new Promise(r => { s.p.once('close', c => r(c)); s.p.kill('SIGTERM'); });
  assert.equal(code, 0);
  const staff = JSON.parse(await readFile(path.join(dir, 'heyet.json'), 'utf8'));
  assert.ok(staff.hired.includes('analyst'));
  await rm(dir, { recursive: true, force: true });
});

test('xərc: limit dolubsa yeni iş 429, /api/cost və /api/health göstərir, sosial kvota ayrıdır', async () => {
  const dir = await tmp();
  const { writeFile } = await import('node:fs/promises');
  const t = Date.now(), d = new Date(t), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await writeFile(path.join(dir, 'xerc.jsonl'), JSON.stringify({ t, day, source: 'task', agentId: 'copy', usd: 2.5 }) + '\n');
  const s = await startServer(dir, 0, { COST_DAILY_USD: '2', SOCIAL_BUDGET_USD: '1' });
  try {
    const c = await fetch(s.base + '/api/cost').then(r => r.json());
    assert.equal(c.used.work, 2.5);
    assert.equal(c.limits.work, 2);
    assert.equal(c.today.byAgent.copy, 2.5);
    assert.equal(c.queue.work.max, 3);
    const h = await fetch(s.base + '/api/health').then(r => r.json());
    assert.equal(h.cost.used.work, 2.5);
    for (const [url, data] of [['/api/task', { agentId: 'copy', text: 'Sınaq' }], ['/api/chat', { agentId: 'copy', message: 'salam' }]]) {
      const r = await post(s.base, url, data);
      assert.equal(r.status, 429, url);
      assert.match((await r.json()).error, /COST_DAILY_USD/);
    }
    assert.equal((await post(s.base, '/api/team', { text: 'Böyük iş' })).status, 429);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
  // limit söndürülüb: eyni qeyddən sonra da iş gedir
  const dir2 = await tmp();
  await writeFile(path.join(dir2, 'xerc.jsonl'), JSON.stringify({ t, day, source: 'task', usd: 99 }) + '\n');
  const s2 = await startServer(dir2, 0, { COST_DAILY_USD: 'off' });
  try { assert.equal((await post(s2.base, '/api/task', { agentId: 'copy', text: 'Sınaq' })).status, 200); }
  finally { await s2.stop(); await rm(dir2, { recursive: true, force: true }); }
});

test('hadisə jurnalı və Komanda Mərkəzi: iş hadisələri yazılır, restartdan sonra qalır, /api/center cəmləyir', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  let lastT = 0;
  try {
    const done = waitEvent(s.base, ev => ev.type === 'job' && ev.phase === 'done', 30000);
    await post(s.base, '/api/task', { agentId: 'copy', text: 'Jurnal sınağı' });
    await done;
    await new Promise(r => setTimeout(r, 150));
    const log = await fetch(s.base + '/api/log').then(r => r.json());
    const phases = log.filter(e => e.type === 'job').map(e => e.phase);
    assert.ok(phases.includes('start') && phases.includes('done'), 'başlama və bitmə yazılıb: ' + phases);
    assert.ok(!phases.includes('delta'), 'axın xəttləri jurnala düşmür');
    assert.ok(log.every(e => e.t > 0 && e.type), 'hər qeydin vaxtı və növü var');
    assert.equal(log.find(e => e.phase === 'done')?.agentId, 'copy');
    assert.equal((await fetch(s.base + '/api/log?type=team').then(r => r.json())).length, 0, 'növə görə süzgəc');
    lastT = Math.max(...log.map(e => e.t));
    assert.equal((await fetch(s.base + '/api/log?since=' + lastT).then(r => r.json())).length, 0, 'since');

    const c = await fetch(s.base + '/api/center').then(r => r.json());
    assert.ok(Array.isArray(c.running) && Array.isArray(c.teams) && Array.isArray(c.errors));
    assert.equal(c.queue.work.max, 3);
    assert.equal(c.staff.hired, START_STAFF.length);
    assert.ok(c.cost.limits.work > 0);
  } finally { await s.stop(); }
  const s2 = await startServer(dir);
  try {
    const log2 = await fetch(s2.base + '/api/log').then(r => r.json());
    assert.ok(log2.some(e => e.type === 'job' && e.phase === 'done'), 'restartdan sonra jurnal qalır');
  } finally { await s2.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('yaddaş serverə bağlıdır: yazılışlar əhəmiyyət balı və əhval alır, eyni mətn təkrar yazılmır', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    const done = waitEvent(s.base, ev => ev.type === 'job' && ev.phase === 'done', 30000);
    await post(s.base, '/api/task', { agentId: 'copy', text: 'Yaddaş sınağı üçün qısa slogan' });
    await done; await new Promise(r => setTimeout(r, 300));
    const lines = (await readFile(path.join(dir, 'yaddas', 'copy.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
    assert.ok(lines.length >= 1);
    assert.ok(lines.every(x => x.imp >= 1 && x.imp <= 10), 'hər yazılışda imp var');
    assert.ok(lines.some(x => typeof x.mood === 'number'), 'əhval yazılıb');
    // Rəhbərin eyni qaydası iki dəfə verilsə, ortaq yaddaşa bir dəfə düşür
    const note = 'Daha qısa yaz, rəqəm uydurma';
    const file = (await fetch(s.base + '/api/outputs').then(r => r.json())).find(o => /_copy_/.test(o.f))?.f;
    assert.ok(file, 'nəticə faylı tapıldı');
    await post(s.base, '/api/feedback', { file, verdict: 'ok', note });
    await post(s.base, '/api/feedback', { file, verdict: 'ok', note }); // ikinci dəfə 409 ola bilər, ortaq yaddaş yenə də bir olmalıdır
    // ortaq yaddaşa yazılış arxa fondadır: yavaş maşında bir az gözlə (ən çox 5 s), sonra say tam bir olmalıdır
    let shared = [];
    for (let i = 0; i < 50; i++) { shared = await fetch(s.base + '/api/shared').then(r => r.json()); if (shared.some(x => x.kind === 'qayda' && x.text.includes(note))) break; await new Promise(r => setTimeout(r, 100)); }
    await new Promise(r => setTimeout(r, 300)); // təkrar yazılış gəlsə, onu da görək
    shared = await fetch(s.base + '/api/shared').then(r => r.json());
    assert.equal(shared.filter(x => x.kind === 'qayda' && x.text.includes(note)).length, 1);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('port məşğuldursa server stack trace əvəzinə izah yazıb 1 kodu ilə çıxır', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    const port = new URL(s.base).port;
    const p = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, MOCK: '1', PORT: port, OUT_DIR: path.join(dir, 'o2'), MEMORY_DIR: path.join(dir, 'm2'), PC_DIR: path.join(dir, 'p2'), MEMORY_RUFLO: '0', SOCIAL: '0' } });
    let out = ''; p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (out += d));
    const code = await new Promise(r => p.once('close', r));
    assert.equal(code, 1);
    assert.match(out, new RegExp(`Port ${port} məşğuldur`));
    assert.match(out, /lsof/);
    assert.ok(!/at Server\.setupListenHandle/.test(out), 'xam stack trace yoxdur');
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('təşəbbüs: təklif yaranır, limitlər işləyir, qəbul iş başladır, ikinci cavab 409, rədd əhvalı az dəyişir', async () => {
  const dir = await tmp(); const s = await startServer(dir, 0, { INITIATIVE: '0' });
  try {
    assert.equal((await fetch(s.base + '/api/ideas').then(r => r.json())).length, 0);
    const seen = [];
    for (let i = 0; i < 3; i++) {
      const r = await post(s.base, '/api/ideas/generate', {});
      assert.equal(r.status, 200, 'təklif ' + i);
      const idea = await r.json();
      assert.equal(idea.status, 'new');
      assert.ok(idea.text.length > 10 && idea.agentId);
      seen.push(idea.agentId);
    }
    assert.equal(new Set(seen).size, 3, 'bir işçidən gündə ən çox bir təklif');
    assert.equal((await post(s.base, '/api/ideas/generate', {})).status, 204, 'gündə 3-dən çox yazılmır');
    const list = await fetch(s.base + '/api/ideas?status=new').then(r => r.json());
    assert.equal(list.length, 3);
    const log = await fetch(s.base + '/api/log?type=idea').then(r => r.json());
    assert.equal(log.filter(e => e.phase === 'new').length, 3, 'jurnalda');

    // qəbul: iş başlayır, təklif "accepted", ikinci cavab 409
    const done = waitEvent(s.base, ev => ev.type === 'job' && ev.phase === 'done', 30000);
    const acc = await post(s.base, '/api/ideas/resolve', { id: list[0].id, verdict: 'accept' });
    assert.equal(acc.status, 200);
    const accBody = await acc.json();
    assert.equal(accBody.idea.status, 'accepted');
    assert.ok(accBody.jobId);
    assert.equal((await done).agentId, list[0].agentId);
    assert.equal((await post(s.base, '/api/ideas/resolve', { id: list[0].id, verdict: 'dismiss' })).status, 409);
    // rədd
    const moodBefore = (await fetch(s.base + '/api/staff').then(r => r.json())).mood?.[list[1].agentId]?.v;
    const dis = await post(s.base, '/api/ideas/resolve', { id: list[1].id, verdict: 'dismiss' });
    assert.equal((await dis.json()).idea.status, 'dismissed');
    const moodAfter = (await fetch(s.base + '/api/staff').then(r => r.json())).mood?.[list[1].agentId]?.v;
    if (moodBefore != null && moodAfter != null) assert.ok(moodBefore - moodAfter < 0.05, 'rədd əhvalı çox salmır');
    assert.equal((await post(s.base, '/api/ideas/resolve', { id: 'yoxdur', verdict: 'accept' })).status, 404);
    assert.equal((await post(s.base, '/api/ideas/resolve', { id: list[2].id, verdict: 'bəlkə' })).status, 400);
    assert.equal((await fetch(s.base + '/api/center').then(r => r.json())).ideas, 1, 'cavabsız 1 təklif qalıb');
  } finally { await s.stop(); }
  // restartdan sonra təkliflər qalır
  const s2 = await startServer(dir, 0, { INITIATIVE: '0' });
  try {
    const all = await fetch(s2.base + '/api/ideas').then(r => r.json());
    assert.equal(all.length, 3);
    assert.deepEqual(all.map(x => x.status).sort(), ['accepted', 'dismissed', 'new']);
  } finally { await s2.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('proqram: manifest ofisin adı ilə, ikonlar mövcud; kökdə CLAUDE.md/GEMINI.md yoxdur (işçilərin promptuna düşərdi)', async () => {
  const { existsSync } = await import('node:fs');
  for (const f of ['CLAUDE.md', 'GEMINI.md', '.claude/CLAUDE.md']) assert.equal(existsSync(new URL(`../${f}`, import.meta.url)), false, f);
  for (const f of ['icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-180.png', 'favicon-32.png']) assert.ok(existsSync(new URL(`../public/icons/${f}`, import.meta.url)), f);
});

test('proqram: manifest serverdən ofisin adı ilə gəlir', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    await post(s.base, '/api/setup', { done: true, company: 'Microsoft' });
    const r = await fetch(s.base + '/manifest.webmanifest');
    assert.match(r.headers.get('content-type'), /manifest\+json/);
    const m = await r.json();
    assert.equal(m.name, 'Microsoft: ofis'); assert.equal(m.display, 'standalone');
    for (const i of m.icons) assert.equal((await fetch(s.base + i.src)).status, 200, i.src);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('kompüterə əlavə edilmiş mətn yalnız həmin işçinin tapşırığına bağlanır', async () => {
  const dir = await tmp(), server = await startServer(dir), { base } = server;
  try {
    const response = await post(base, '/api/pc/file', { agentId: 'cmo', title: 'Sınaq brifi', text: 'Cümə gününün iş materialı.' });
    assert.equal(response.status, 201, await response.clone().text());
    const { file } = await response.json();
    const read = id => fetch(base + '/api/pc/file?' + new URLSearchParams({ id, f: file }));
    const listing = await fetch(base + '/api/pc?id=cmo').then(r => r.json());
    assert.equal(listing.mode, 'mock');
    assert.equal(listing.dir, undefined);
    assert.ok(listing.files.some(row => row.f === file));
    assert.match((await (await read('cmo')).json()).text, /Cümə gününün iş materialı/);
    assert.equal((await read('copy')).status, 404);
    assert.equal((await post(base, '/api/task', { agentId: 'copy', text: 'Brifi təhlil et', inputFile: file })).status, 404);
    const done = waitEvent(base, ev => ev.type === 'job' && ev.phase === 'done');
    assert.equal((await post(base, '/api/task', { agentId: 'cmo', text: 'Brifi təhlil et', inputFile: file })).status, 200);
    await done;
    assert.equal((await post(base, '/api/pc/file', { agentId: 'cmo', title: 'Böyük sənəd', text: 'a'.repeat(32_001) })).status, 400);
  } finally { await server.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('hesablar: sirr qayıtmır, qoşulmayan mənbə not_configured, uzaq başlıq bağlanır', async () => {
  const dir = await tmp(); const s = await startServer(dir);
  try {
    const response = await fetch(s.base + '/api/connections');
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    const view = await response.json();
    assert.equal(view.items.find(item => item.id === 'gsc').status, 'not_configured');
    assert.equal(view.items.every(item => item.status === 'not_configured'), true);
    assert.deepEqual(view.access.find(agent => agent.id === 'seo').providers, ['gsc']);
    assert.equal(view.google.connected, false);
    assert.equal(view.panel, undefined);
    assert.doesNotMatch(JSON.stringify(view), /private_key|refreshToken|clientSecret|BEGIN /);
    const origin = new URL(s.base).origin;
    const browser = { origin, 'sec-fetch-site': 'same-origin' };
    const spoof = await fetch(s.base + '/api/connections', { headers: { 'sec-fetch-site': 'same-origin' } }).then(r => r.json());
    assert.equal(spoof.panel, undefined);
    assert.equal(await rawCookie(s.base + '/setup.html'), '');
    const setCookie = await rawCookie(s.base + '/setup.html', {
      'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate', 'sec-fetch-user': '?1', 'sec-fetch-site': 'none',
    });
    const cookie = /ofis_panel=([a-f0-9]{64})/.exec(setCookie);
    assert.ok(cookie, setCookie);
    assert.match(setCookie, /HttpOnly/);
    const bad = await post(s.base, '/api/connections/google/start', {});
    assert.equal(bad.status, 403);
    const forged = await fetch(s.base + '/api/connections/settings', {
      method: 'POST', headers: { ...browser, 'content-type': 'application/json', 'x-ofis-panel': cookie[1] },
      body: JSON.stringify({ writes: true }),
    });
    assert.equal(forged.status, 403);
    const typed = await fetch(s.base + '/api/connections/google/start', {
      method: 'POST', headers: { ...browser, 'content-type': 'application/json', cookie: `ofis_panel=${cookie[1]}` },
      body: '{}',
    });
    assert.equal(typed.status, 400);
    assert.match((await typed.json()).error, /Client ID/);
    const broken = await fetch(s.base + '/api/connections/google/service-account', {
      method: 'POST', headers: { ...browser, 'content-type': 'application/json', cookie: `ofis_panel=${cookie[1]}` },
      body: JSON.stringify({ serviceAccount: { type: 'user' } }),
    });
    assert.equal(broken.status, 400);
    const driven = await fetch(s.base + '/api/connections?probe=1');
    assert.equal(driven.status, 403);
    const cross = await fetch(s.base + '/api/connections?probe=1', { headers: { 'sec-fetch-site': 'cross-site', cookie: `ofis_panel=${cookie[1]}` } });
    assert.equal(cross.status, 403);
    const doctor = await post(s.base, '/api/connections/doctor', {});
    assert.equal(doctor.status, 200);
    assert.equal((await doctor.json()).items.every(item => item.status === 'not_configured'), true);
    const checked = await fetch(s.base + '/api/connections?probe=1', { headers: { 'sec-fetch-site': 'same-origin', cookie: `ofis_panel=${cookie[1]}` } });
    assert.equal(checked.status, 200);
    assert.equal((await checked.json()).items.every(item => item.status === 'not_configured'), true);
    const forwarded = await fetch(s.base + '/api/connections', { headers: { 'x-forwarded-for': '203.0.113.5' } });
    assert.ok([401, 403].includes(forwarded.status));
    assert.doesNotMatch(await forwarded.text(), /not_configured/);
    const script = await fetch(s.base + '/connections-ui.js', { headers: { 'x-forwarded-for': '203.0.113.5' } });
    assert.ok([401, 403].includes(script.status));
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});
