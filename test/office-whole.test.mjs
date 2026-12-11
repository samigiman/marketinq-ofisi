// Ofis bir bütövdür: ayrıca «AI Lab» bölməsi yoxdur. Rəhbər masası işi bölür, müzakirə aparır və heyəti göstərir,
// Yekun otağı komanda işini, müzakirəni və kampaniyaları bir kart siyahısında toplayır.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildYekun, yekunCounts } from '../public/js/yekun.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = f => readFile(path.join(ROOT, f), 'utf8');

function startServer(outDir) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['server.mjs'], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env, MOCK: '1', PORT: '0', OUT_DIR: outDir, MEMORY_DIR: path.join(outDir, 'yaddas'),
        PC_DIR: path.join(outDir, 'pc'), MOCK_DELAY: '0', MEMORY_RUFLO: '0', BIRJA_URL: 'off',
        UPDATE_CHECK: '0', AUTO_STUDY: '0',
      },
    });
    let out = '';
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error(`Server başlamadı: ${out}`)); }, 15000);
    p.stdout.on('data', d => {
      out += d;
      const m = out.match(/localhost:(\d+)/);
      if (m) {
        clearTimeout(t);
        resolve({ base: `http://127.0.0.1:${m[1]}`, stop: () => new Promise(r => { p.once('close', r); p.kill('SIGKILL'); }) });
      }
    });
    p.stderr.on('data', d => { out += d; });
    p.on('error', e => { clearTimeout(t); reject(e); });
  });
}

// Brauzerdəki live.js ilə eyni sorğu: yalnız content-type başlığı.
async function post(base, url, data) {
  const r = await fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const getJson = (base, url) => fetch(base + url, { cache: 'no-store' }).then(r => r.json());

async function pollUntil(fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('Gözləmə vaxtı bitdi');
    await new Promise(r => setTimeout(r, 100));
  }
}

describe('Yekun otağı: bütün işlər bir siyahıda (yekun.js)', () => {
  const names = { cmo: 'Elvin', copy: 'Leyla', seo: 'Tural', analyst: 'Səbinə' };
  const nameOf = id => names[id] || id;
  const sample = {
    teams: [
      { id: 't1', text: 'Yay endirimi postu', lead: 'cmo', status: 'done', file: 'tapsiriqlar/yay.md', at: 1000,
        parts: [{ agentId: 'copy', task: 'Mətn', status: 'done', file: 'tapsiriqlar/yay-metn.md' }, { agentId: 'seo', task: 'Açar sözlər', status: 'done' }] },
      { id: 't2', text: 'Blog planı', lead: 'cmo', status: 'partial', file: 'tapsiriqlar/blog.md', at: 500, parts: [] },
    ],
    discussions: [
      { id: 'd1', topic: 'Büdcəni kanallara necə bölək?', status: 'running', moderatorId: 'cmo', rounds: 2, currentRound: 1,
        participantDetails: [{ id: 'cmo', name: 'Elvin' }, { id: 'analyst', name: 'Səbinə' }], createdAt: 200 },
      { id: 'd2', topic: 'Yeni il mesajı', status: 'done', moderatorId: 'cmo', proposalFile: 'muzakireler/yeni-il.md',
        participantDetails: [{ id: 'cmo', name: 'Elvin' }], createdAt: 50, finishedAt: 2000 },
    ],
    campaigns: [
      { id: 'c0', name: 'Qaralama', status: 'draft', createdAt: 9999, steps: [] },
      { id: 'c1', name: 'Bahar kampaniyası', status: 'done', file: 'kampaniyalar/bahar/00-tam-kampaniya.md', updatedAt: 1500,
        steps: [{ agentId: 'copy', file: 'kampaniyalar/bahar/01-metn.md' }] },
    ],
    campaignsV2: [
      { id: 'v1', brief: { name: 'Tam buraxılış' }, status: 'waiting_approval', createdAt: 100,
        steps: [{ agentId: 'seo', out: 'SEO planı', file: 'kampaniyalar/tam/seo.md' }, { agentId: 'copy', out: 'Mətn' }] },
    ],
  };

  it('dörd mənbəni eyni kart formasına gətirir, qaralamanı göstərmir', () => {
    const items = buildYekun(sample, { nameOf });
    assert.deepEqual(items.map(i => i.key).sort(), ['camp2:v1', 'camp:c1', 'talk:d1', 'talk:d2', 'team:t1', 'team:t2']);
    const team = items.find(i => i.key === 'team:t1');
    assert.equal(team.kind, 'team');
    assert.equal(team.lead, 'Elvin');
    assert.deepEqual(team.people, ['Leyla', 'Tural']);
    assert.equal(team.file, 'tapsiriqlar/yay.md');
    assert.equal(team.parts.length, 2);
    assert.equal(team.parts[1].file, null);
    const talk = items.find(i => i.key === 'talk:d2');
    assert.equal(talk.file, 'muzakireler/yeni-il.md');
    assert.equal(talk.state, 'done');
    const v2 = items.find(i => i.key === 'camp2:v1');
    assert.equal(v2.title, 'Tam buraxılış');
    assert.equal(v2.state, 'waiting');
    assert.equal(v2.parts.length, 1);
  });

  it('təsdiq gözləyən və gedən işlər yuxarıda, sonra hazırlar ən təzədən', () => {
    const items = buildYekun(sample, { nameOf });
    assert.deepEqual(items.map(i => i.key), ['camp2:v1', 'talk:d1', 'talk:d2', 'camp:c1', 'team:t1', 'team:t2']);
  });

  it('rəhbər gedən müzakirəni dayandıra, yarımçıq komanda işini yenidən böldürə bilər', () => {
    const items = buildYekun(sample, { nameOf });
    assert.deepEqual(items.find(i => i.key === 'talk:d1').action, { type: 'cancel-talk', id: 'd1' });
    assert.deepEqual(items.find(i => i.key === 'team:t2').action, { type: 'retry-team', id: 't2' });
    assert.equal(items.find(i => i.key === 'team:t1').action, null);
    assert.match(items.find(i => i.key === 'talk:d1').note, /2 raunddan 1-ci/);
  });

  it('say: neçəsi gedir, neçəsi təsdiq gözləyir, neçəsi hazırdır', () => {
    assert.deepEqual(yekunCounts(buildYekun(sample, { nameOf })), { running: 1, ready: 4, waiting: 1 });
    assert.deepEqual(yekunCounts(buildYekun({})), { running: 0, ready: 0, waiting: 0 });
  });

  it('saxlanılmış, «completed» və tanınmayan statuslar «gedir» kimi görünmür', () => {
    const items = buildYekun({
      campaigns: [{ id: 'p', name: 'Saxlanılan', status: 'paused', steps: [] }],
      campaignsV2: [
        { id: 'a', brief: { name: 'Bitən' }, status: 'completed', finalFile: 'kampaniyalar/a/00.md', steps: [] },
        { id: 'b', brief: { name: 'Yeni status' }, status: 'archived', finalFile: 'kampaniyalar/b/00.md', steps: [] },
      ],
    });
    const by = key => items.find(i => i.key === key);
    assert.equal(by('camp:p').state, 'waiting');
    assert.equal(by('camp2:a').state, 'done');
    assert.equal(by('camp2:a').statusLabel, 'Hazırdır');
    assert.equal(by('camp2:b').state, 'done');
  });

  it('başqa pəncərədən açılan hissə fokusu bağlanan pəncərənin açıcısına qaytarır', async () => {
    const lo = await src('public/js/living-office.js');
    assert.match(lo, /const back = host \? host\._opener : b;\n  if \(host\?\.open\) host\.close\(\);/);
  });

  it('ingiliscə ekranda növ və vəziyyət ingiliscədir', () => {
    const it0 = buildYekun({ teams: [sample.teams[0]] }, { nameOf, en: true })[0];
    assert.equal(it0.kindLabel, 'Team project');
    assert.equal(it0.statusLabel, 'Ready');
  });
});

describe('Ekran: ayrıca AI Lab yoxdur, hissələr ofisin öz yerlərindədir', () => {
  it('dock-da AI Lab və Görüş düyməsi yoxdur, Kampaniya yerinə Rəhbər, İşlər yerinə Yekun var', async () => {
    const ui = await src('public/js/ui.js');
    const dock = ui.slice(ui.indexOf('const dockItems = ['), ui.indexOf('];', ui.indexOf('const dockItems = [')));
    assert.ok(!dock.includes('btnMeet'));
    assert.match(dock, /\['btnCamp', 'star', l\('Rəhbər', 'Lead'\)/);
    assert.match(dock, /\['btnOut', 'flag', l\('Yekun', 'Results'\)/);
    const more = ui.slice(ui.indexOf('const moreItems = ['), ui.indexOf('];', ui.indexOf('const moreItems = [')));
    assert.ok(!more.includes('mMeet'));
    const lo = await src('public/js/living-office.js');
    assert.ok(!lo.includes("'btnLivingLab'") && !lo.includes("'mLivingLab'"), 'ayrıca AI Lab düyməsi yaradılmamalıdır');
    assert.ok(!lo.includes('lo-tabs'), 'bölmələr arası tab zolağı olmamalıdır');
    for (const file of ['public/js/ui.js', 'public/js/living-office.js']) {
      const text = await src(file);
      assert.ok(!/l\('[^']*AI Lab/.test(text), `${file}: ekranda «AI Lab» sözü qalmamalıdır`);
    }
  });

  it('Rəhbər masası üç işi bir yerdə verir: işi böl, müzakirə, kampaniya; heyəti də göstərir', async () => {
    const ui = await src('public/js/ui.js');
    assert.match(ui, /value="team" checked> \$\{l\('İşi böl'/);
    assert.match(ui, /value="talk"> \$\{l\('Müzakirə'/);
    assert.match(ui, /value="camp"> \$\{l\('Kampaniya'/);
    assert.match(ui, /await live\.discuss\(topic\)/);
    assert.match(ui, /id="leadStaff"/);
    assert.match(ui, /data-lead-learn=/);
    const live = await src('public/live.js');
    assert.match(live, /live\.discuss = async \(topic\) => post\('\/api\/discussion', \{ topic \}\)/);
  });

  it('hissələr ofisin yerlərinə bağlıdır: Komanda → bazar, İdarəetmə → model, müştərilər, öyrənmə', async () => {
    const lo = await src('public/js/living-office.js');
    assert.match(lo, /sectionButton\('market'/);
    assert.match(lo, /sectionButton\('settings'/);
    assert.match(lo, /sectionButton\('workspaces'/);
    assert.match(lo, /sectionButton\('learning'/);
    assert.match(lo, /document\.addEventListener\('office:section'/);
  });

  it('Yekun otağı ilk açılanda «Yekunlar» bölməsini göstərir və canlı hadisələrlə təzələnir', async () => {
    const ui = await src('public/js/ui.js');
    assert.match(ui, /let outTab = 'yekun';/);
    assert.match(ui, /for \(const t of \['team', 'campaign', 'campaign-v2', 'discussion'\]\) live\.sub\(t/);
  });
});

describe('Rəhbər müzakirə aparır, nəticə Yekun otağına düşür (canlı server)', () => {
  let outDir, srv;
  before(async () => { outDir = await mkdtemp(path.join(tmpdir(), 'ofis-whole-')); srv = await startServer(outDir); });
  after(async () => { await srv?.stop(); if (outDir) await rm(outDir, { recursive: true, force: true }); });

  it('brauzerin sorğusu ilə müzakirə başlayır, CMO aparır, yekun sənədi açılır və Yekun kartında görünür', async () => {
    const hired = (await getJson(srv.base, '/api/staff')).hired;
    assert.ok(hired.includes('cmo'), 'rəhbər (CMO) standart heyətdə olmalıdır');
    const start = await post(srv.base, '/api/discussion', { topic: 'Yeni il kampaniyasında büdcəni kanallara necə bölək?' });
    assert.equal(start.status, 200, JSON.stringify(start.json));
    assert.equal(start.json.discussion.moderatorId, 'cmo');
    assert.ok(start.json.discussion.participants.length >= 2, 'rəhbər iştirakçıları özü seçməlidir');

    const done = await pollUntil(async () => {
      const list = (await getJson(srv.base, '/api/discussions')).discussions;
      const d = list.find(x => x.id === start.json.discussionId);
      return ['done', 'error', 'cancelled'].includes(d?.status) ? d : null;
    });
    assert.equal(done.status, 'done', done.error || '');
    assert.ok(done.proposalFile);
    const doc = await fetch(`${srv.base}/api/output?f=${encodeURIComponent(done.proposalFile)}`);
    assert.equal(doc.status, 200);

    const sources = {
      teams: await getJson(srv.base, '/api/teams'),
      discussions: (await getJson(srv.base, '/api/discussions')).discussions,
      campaigns: await getJson(srv.base, '/api/campaigns'),
      campaignsV2: (await getJson(srv.base, '/api/v2/campaigns')).campaigns,
    };
    const card = buildYekun(sources).find(i => i.key === `talk:${done.id}`);
    assert.ok(card, 'müzakirə Yekun otağında kart kimi görünməlidir');
    assert.equal(card.file, done.proposalFile);
    assert.equal(card.state, 'done');
  });

  it('boş mövzu ilə müzakirə başlamır', async () => {
    const r = await post(srv.base, '/api/discussion', { topic: '  ' });
    assert.equal(r.status, 400);
  });
});
