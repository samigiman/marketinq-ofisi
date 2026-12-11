// Living Office boşluqları: v2 kampaniya hadisələri main panelə qarışmır, AI Lab main xərc limiti
// və növbəsindən keçir, main işçi siyahısı ilə sinxrondur, 3D ofis üçün hadisələr göndərilir.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function startServer(outDir, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['server.mjs'], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env, MOCK: '1', PORT: '0', OUT_DIR: outDir, MEMORY_DIR: path.join(outDir, 'yaddas'),
        PC_DIR: path.join(outDir, 'pc'), MOCK_DELAY: '0', MEMORY_RUFLO: '0', BIRJA_URL: 'off',
        UPDATE_CHECK: '0', AUTO_STUDY: '0', ...extraEnv,
      },
    });
    let out = '';
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error(`Server başlamadı: ${out}`)); }, 15000);
    p.stdout.on('data', d => {
      out += d;
      const m = out.match(/localhost:(\d+)/);
      if (m) {
        clearTimeout(t);
        resolve({ p, base: `http://127.0.0.1:${m[1]}`, stop: () => new Promise(r => { p.once('close', r); p.kill('SIGKILL'); }) });
      }
    });
    p.stderr.on('data', d => { out += d; });
    p.on('error', e => { clearTimeout(t); reject(e); });
  });
}

async function api(base, method, urlPath, body) {
  const res = await fetch(base + urlPath, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text };
}

// SSE axınını dinləyir; stop() çağırılana qədər gələn bütün hadisələri toplayır.
function collectEvents(base) {
  const ac = new AbortController();
  const events = [];
  const done = (async () => {
    try {
      const r = await fetch(base + '/api/events', { signal: ac.signal });
      const dec = new TextDecoder(); let buf = '';
      for await (const chunk of r.body) {
        buf += dec.decode(chunk, { stream: true }); let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const b = buf.slice(0, i); buf = buf.slice(i + 2);
          if (b.startsWith('data: ')) events.push(JSON.parse(b.slice(6)));
        }
      }
    } catch {}
  })();
  return { events, stop: async () => { ac.abort(); await done; } };
}

async function pollUntil(fn, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 50)); }
  throw new Error('gözləmə vaxtı bitdi');
}

describe('v2 kampaniya hadisələri', () => {
  let outDir, srv;
  before(async () => { outDir = await mkdtemp(path.join(tmpdir(), 'ofis-gaps-')); srv = await startServer(outDir); });
  after(async () => { await srv?.stop(); if (outDir) await rm(outDir, { recursive: true, force: true }); });

  it('öz tipi ilə gəlir (campaign-v2), main «campaign» panelinə düşmür', async () => {
    const sse = collectEvents(srv.base);
    await new Promise(r => setTimeout(r, 100));
    const start = await api(srv.base, 'POST', '/api/v2/campaign', { templateId: 'seo-growth', pauseAtCheckpoints: false, brief: { name: 'Tip testi' } });
    assert.equal(start.status, 200);
    const id = start.json.campaignId;
    await pollUntil(() => sse.events.some(e => e.type === 'campaign-v2' && e.campaignId === id && e.phase === 'done'));
    await sse.stop();
    const v2 = sse.events.filter(e => e.campaignId === id);
    assert.ok(v2.length > 3);
    assert.deepEqual([...new Set(v2.map(e => e.type))].filter(t => t !== 'learning'), ['campaign-v2']);
    assert.ok(!sse.events.some(e => e.type === 'campaign'), 'main «campaign» tipi v2 üçün istifadə olunmamalıdır');
  });
});

describe('müştəri tərəfi (statik yoxlama)', () => {
  it('live.js AI Lab hadisələrini ötürür, main kampaniya handleri yalnız «campaign» tipinə baxır', async () => {
    const liveJs = await readFile(path.join(ROOT, 'public/live.js'), 'utf8');
    const m = liveJs.match(/export const LIVING_EVENT_TYPES = (\[[^\]]+\])/);
    assert.ok(m);
    const types = JSON.parse(m[1].replace(/'/g, '"'));
    for (const t of ['campaign-v2', 'discussion', 'research', 'learning']) assert.ok(types.includes(t), t);
    assert.ok(!types.includes('campaign'));
    const lo = await readFile(path.join(ROOT, 'public/js/living-office.js'), 'utf8');
    assert.ok(!lo.includes("new EventSource("), 'AI Lab ikinci SSE bağlantısı açmamalıdır');
    assert.ok(!/ev\.type === 'campaign'[^-]/.test(lo));
  });
});

describe('AI Lab heyəti main heyətinə bağlıdır', () => {
  let outDir, srv;
  before(async () => { outDir = await mkdtemp(path.join(tmpdir(), 'ofis-gaps-staff-')); srv = await startServer(outDir); });
  after(async () => { await srv?.stop(); if (outDir) await rm(outDir, { recursive: true, force: true }); });

  it('roster yalnız main-də işləyənləri göstərir, qəbul/çıxarma main heyətini dəyişir', async () => {
    const staff0 = await api(srv.base, 'GET', '/api/staff');
    const hired0 = staff0.json.hired;
    const roster0 = await api(srv.base, 'GET', '/api/roster');
    assert.deepEqual(roster0.json.active.map(a => a.id).sort(), [...hired0].sort());
    assert.ok(!hired0.includes('seo'));

    const hire = await api(srv.base, 'POST', '/api/roster/hire', { id: 'seo', name: 'SEO' });
    assert.equal(hire.status, 200);
    assert.equal(hire.json.agent.id, 'seo');
    assert.ok((await api(srv.base, 'GET', '/api/staff')).json.hired.includes('seo'));
    assert.ok((await api(srv.base, 'GET', '/api/roster')).json.active.some(a => a.id === 'seo'));

    const fire = await api(srv.base, 'POST', '/api/roster/seo/fire', {});
    assert.equal(fire.status, 200);
    assert.ok(!(await api(srv.base, 'GET', '/api/staff')).json.hired.includes('seo'));
    const roster2 = await api(srv.base, 'GET', '/api/roster');
    assert.ok(!roster2.json.active.some(a => a.id === 'seo'));
    assert.ok(roster2.json.alumni.some(a => a.id === 'seo'));

    // main qaydası: direktoru çıxarmaq olmaz
    const fireCmo = await api(srv.base, 'POST', '/api/roster/cmo/fire', {});
    assert.equal(fireCmo.status, 409);

    // işdə olmayan işçi ilə məsləhət olmur
    const consult = await api(srv.base, 'POST', '/api/consult', { fromAgentId: 'cmo', toAgentId: 'seo', question: 'Salam?' });
    assert.equal(consult.status, 404);
  });

  it('kampaniyada işdə olmayan işçinin addımı buraxılır, kampaniya dayanmır', async () => {
    const start = await api(srv.base, 'POST', '/api/v2/campaign', { templateId: 'seo-growth', pauseAtCheckpoints: false, brief: { name: 'Buraxma testi' } });
    assert.equal(start.status, 200);
    const done = await pollUntil(async () => {
      const list = await api(srv.base, 'GET', '/api/v2/campaigns');
      const c = list.json.campaigns.find(x => x.id === start.json.campaignId);
      return ['done', 'error'].includes(c?.status) ? c : null;
    }, 60000);
    assert.equal(done.status, 'done', done.error);
    const seo = done.steps.find(s => s.agentId === 'seo');
    assert.equal(seo.status, 'skipped');
    assert.ok(done.steps.some(s => s.status === 'done'));
  });
});

// Saxta `claude` CLI: canlı rejimdə main provayder yolu yoxlanılır, real model çağırılmır.
const FAKE_CLAUDE = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
const out = o => console.log(JSON.stringify(o));
const text = 'Saxta cavab: H1 üçün «onlayn elektronika mağazası» uyğundur.';
out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
out({ type: 'result', is_error: false, result: text, usage: { input_tokens: 10, output_tokens: 5 }, num_turns: 1, total_cost_usd: 0.001 });
`;

describe('AI Lab LLM çağırışları main limiti və növbəsindən keçir', () => {
  let dir, srv;
  before(async () => {
    const { mkdir, writeFile, chmod } = await import('node:fs/promises');
    dir = await mkdtemp(path.join(tmpdir(), 'ofis-gaps-live-'));
    const bin = path.join(dir, 'bin'); await mkdir(bin);
    await writeFile(path.join(bin, 'claude'), FAKE_CLAUDE); await chmod(path.join(bin, 'claude'), 0o755);
    srv = await startServer(path.join(dir, 'out'), {
      MOCK: '', PATH: bin + path.delimiter + process.env.PATH, AI_PROVIDERS: 'claude', SOCIAL: '0',
      SKILLS_DIR: path.join(dir, 'skills'), COST_DAILY_CALLS: '1', COST_DAILY_USD: '10',
    });
  });
  after(async () => { await srv?.stop(); if (dir) await rm(dir, { recursive: true, force: true }); });

  it('məsləhət main provayderi ilə gedir, xərcə «lab» kimi yazılır; limit dolanda 429', async () => {
    const st = await api(srv.base, 'GET', '/api/settings');
    assert.equal(st.json.status.provider, 'main');
    assert.equal(st.json.status.mode, 'live');

    const first = await api(srv.base, 'POST', '/api/consult', { fromAgentId: 'copy', toAgentId: 'marketer', question: 'Landing üçün H1?' });
    assert.equal(first.status, 200, first.text);
    assert.match(first.json.answer, /Saxta cavab/);

    const cost = await pollUntil(async () => {
      const c = (await api(srv.base, 'GET', '/api/cost')).json;
      return c.today.calls >= 1 ? c : null;
    });
    assert.equal(cost.today.calls, 1);
    assert.ok(cost.today.bySource.lab > 0, 'AI Lab çağırışı main xərc jurnalına «lab» mənbəyi ilə düşməlidir');

    // COST_DAILY_CALLS=1 doldu: AI Lab işi başlamır
    for (const [url, body] of [
      ['/api/consult', { fromAgentId: 'copy', toAgentId: 'marketer', question: 'Yenə?' }],
      ['/api/discussion', { topic: 'Büdcə', rounds: 1, includeResearch: false, participantIds: ['cmo', 'marketer'] }],
      ['/api/research', { agentId: 'marketer', topic: 'Trendlər' }],
      ['/api/v2/campaign', { templateId: 'seo-growth', brief: { name: 'Limit' } }],
    ]) {
      const r = await api(srv.base, 'POST', url, body);
      assert.equal(r.status, 429, `${url}: ${r.text}`);
      assert.match(r.json.error, /COST_DAILY_CALLS/);
    }
  });
});

describe('3D ofis: AI Lab hadisələri (lab-3d.js)', () => {
  // Səhnəsiz saxta işçi: Agent sinfinin lab-3d.js-in istifadə etdiyi hissəsi.
  function fakeAgent(id, { hired = true, mode = 'free' } = {}) {
    const a = {
      id, hired, mode, status: 'idle', anim: 'idle', bubble: '', flashText: '', walked: null, activities: {},
      say(t) { a.bubble = t; },
      flash(t) { a.flashText = t; },
      walkTo(x, z) { a.walked = { x, z }; return Promise.resolve(); },
      sleep() { return new Promise(r => setTimeout(r, 1)); },
      run(script, m) { a.mode = m; a.running = script().finally(() => { a.mode = 'free'; }); },
      setActivity(source, entry, expected) {
        if (expected !== undefined && a.activities[source]?.id !== expected) return;
        if (entry) a.activities[source] = entry; else delete a.activities[source];
      },
    };
    return a;
  }

  it('müzakirə: iştirakçılar görüş yerinə keçir, danışanın balonu var, sonda masaya qayıdırlar', async () => {
    const { createLabDirector } = await import('../public/js/lab-3d.js');
    const agents = { cmo: fakeAgent('cmo'), copy: fakeAgent('copy'), seo: fakeAgent('seo', { hired: false }), smm: fakeAgent('smm', { mode: 'task' }) };
    const spots = { present: { x: 1, z: 2, rot: 0 }, seats: [{ x: 3, z: 4, rot: 0 }, { x: 5, z: 6, rot: 0 }] };
    const dir = createLabDirector({ getAgent: id => agents[id], meetingSpots: () => spots, setTimeout: () => 0 });
    const discussion = { id: 'd1', topic: 'Novruz büdcəsi', participants: ['cmo', 'copy', 'seo', 'smm'], moderatorId: 'cmo' };
    dir.handle({ type: 'discussion', phase: 'start', discussionId: 'd1', discussion });
    await new Promise(r => setTimeout(r, 10));
    assert.deepEqual(agents.cmo.walked, { x: 1, z: 2 });
    assert.deepEqual(agents.copy.walked, { x: 3, z: 4 });
    assert.equal(agents.copy.status, 'meeting');
    assert.equal(agents.seo.walked, null, 'işdə olmayan görüşə gəlmir');
    assert.equal(agents.smm.walked, null, 'başqa işdə olan yerində qalır');

    dir.handle({ type: 'discussion', phase: 'turn-start', discussionId: 'd1', agentId: 'copy' });
    assert.equal(agents.copy.anim, 'talk');
    dir.handle({ type: 'discussion', phase: 'turn-done', discussionId: 'd1', agentId: 'copy', message: { text: 'TikTok-a **60%** ayıraq.' } });
    assert.match(agents.copy.bubble, /TikTok-a 60% ayıraq/);
    dir.handle({ type: 'discussion', phase: 'turn-done', discussionId: 'd1', agentId: 'smm', message: { text: 'Razıyam' } });
    assert.equal(agents.smm.flashText, 'Razıyam', 'görüşdə olmayan iştirakçı yerindən danışır');

    dir.handle({ type: 'discussion', phase: 'done', discussionId: 'd1', discussion });
    await Promise.all([agents.cmo.running, agents.copy.running]);
    assert.equal(agents.copy.mode, 'free');
    assert.equal(spots.seats[0].busy, null, 'görüş yeri boşalır');
    assert.equal(dir.meetings.size, 0);
  });

  it('araşdırma və öyrənmə işçinin öz kompüterində vəziyyət kimi görünür', async () => {
    const { createLabDirector } = await import('../public/js/lab-3d.js');
    const agents = { seo: fakeAgent('seo') };
    const timers = [];
    const dir = createLabDirector({ getAgent: id => agents[id], meetingSpots: () => ({ seats: [] }), setTimeout: fn => timers.push(fn) });
    dir.handle({ type: 'research', phase: 'start', agentId: 'seo', topic: 'SEO trendləri' });
    assert.equal(agents.seo.activities.lab.kind, 'research');
    dir.handle({ type: 'research', phase: 'done', agentId: 'seo', topic: 'SEO trendləri' });
    assert.equal(agents.seo.activities.lab, undefined);

    dir.handle({ type: 'learning', phase: 'study', agentId: 'seo' });
    assert.equal(agents.seo.activities.learn.kind, 'learn');
    timers.forEach(fn => fn());
    assert.equal(agents.seo.activities.learn, undefined);
  });

  it('agents.js «learn» fəaliyyətini «Öyrənir» vəziyyətinə çevirir', async () => {
    const src = await readFile(path.join(ROOT, 'public/js/agents.js'), 'utf8');
    assert.match(src, /learning: \[l\('Öyrənir'/);
    assert.match(src, /this\.activities\.lab \|\| this\.activities\.learn/);
    assert.match(src, /active\?\.kind === 'learn' \? 'learning'/);
  });
});

describe('AI Lab telefondan (girişli sessiya ilə)', () => {
  const PW = 'cox-uzun-ofis-sifresi';
  const HOST = 'ofis.example', ORIGIN = 'https://ofis.example';
  // Tunel sorğusu: başqa Host və yönləndirmə başlığı (test/telefon.test.mjs-dəki kimi)
  const far = (base, method, p, { cookie, data } = {}) => new Promise((resolve, reject) => {
    const u = new URL(base + p), body = data === undefined ? '' : JSON.stringify(data);
    const h = { host: HOST, 'x-forwarded-for': '203.0.113.9', 'x-forwarded-proto': 'https', ...(method !== 'GET' ? { origin: ORIGIN } : {}),
      ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } : {}) };
    const r = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: h },
      x => { let b = ''; x.on('data', d => (b += d)); x.on('end', () => { let json = null; try { json = JSON.parse(b); } catch {} resolve({ status: x.statusCode, json, headers: x.headers }); }); });
    r.on('error', reject); r.end(body);
  });
  let outDir, srv;
  before(async () => { outDir = await mkdtemp(path.join(tmpdir(), 'ofis-gaps-remote-')); srv = await startServer(outDir, { REMOTE_CONTROL: '1', OFFICE_PASSWORD: PW, SOCIAL: '0' }); });
  after(async () => { await srv?.stop(); if (outDir) await rm(outDir, { recursive: true, force: true }); });

  it('girişsiz bağlıdır; girişlə iş başlatmaq olar, ayarlar yalnız ofisin kompüterindən', async () => {
    assert.equal((await far(srv.base, 'GET', '/api/roster')).status, 401);
    assert.equal((await far(srv.base, 'POST', '/api/consult', { data: { fromAgentId: 'cmo', toAgentId: 'copy', question: 'Salam?' } })).status, 401);

    const login = await far(srv.base, 'POST', '/api/login', { data: { password: PW } });
    assert.equal(login.status, 200);
    const cookie = login.headers['set-cookie'][0].split(';')[0];

    const roster = await far(srv.base, 'GET', '/api/roster', { cookie });
    assert.equal(roster.status, 200);
    assert.ok(roster.json.active.some(a => a.id === 'cmo'));
    const consult = await far(srv.base, 'POST', '/api/consult', { cookie, data: { fromAgentId: 'cmo', toAgentId: 'copy', question: 'Başlıq necə olsun?' } });
    assert.equal(consult.status, 200);
    assert.ok(consult.json.answer.length > 0);

    assert.equal((await far(srv.base, 'GET', '/api/settings', { cookie })).status, 403);
    assert.equal((await far(srv.base, 'POST', '/api/settings', { cookie, data: { provider: 'mock' } })).status, 403);
    assert.equal((await far(srv.base, 'POST', '/api/agent/skills', { cookie, data: { agentId: 'copy', name: 'X' } })).status, 403);
  });
});

describe('v2 kampaniya təsdiq nöqtəsi', () => {
  it('status «waiting_approval» görünən an gələn təsdiq 409 almır (CI yarışı)', async () => {
    const { createCampaignRunner } = await import('../src/campaigns.mjs');
    const { TEAM } = await import('../public/team.js');
    const dir = await mkdtemp(path.join(tmpdir(), 'ofis-gaps-cp-'));
    const saved = new Map();
    let gate = null;
    // Yavaş anbar: təsdiq nöqtəsində saxlama yarımçıq qalır, status isə artıq yaddaşda dəyişib.
    const store = {
      async saveCampaign(c) {
        saved.set(c.id, c);
        if (c.status === 'waiting_approval' && !gate) await new Promise(r => { gate = r; });
      },
      getCampaign: id => saved.get(id) || null,
      getActiveCampaign: () => null,
      listCampaigns: () => [...saved.values()],
    };
    const providers = { run: async ({ mockFn }) => ({ text: mockFn ? mockFn() : 'ok', usage: {} }) };
    const byId = Object.fromEntries(TEAM.map(t => [t.id, t]));
    const runner = createCampaignRunner({ store, memory: null, providers, outDir: dir, byId });
    try {
      const camp = await runner.start({ templateId: 'seo-growth', brief: { name: 'Yarış' }, pauseAtCheckpoints: true });
      await pollUntil(() => gate);
      assert.equal(saved.get(camp.id).status, 'waiting_approval');
      const approved = runner.approve(camp.id, ''); // saxlama hələ bitməyib
      gate();
      await approved;
      await pollUntil(() => ['done', 'error'].includes(saved.get(camp.id).status) && saved.get(camp.id));
      assert.equal(saved.get(camp.id).status, 'done', saved.get(camp.id).error);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('Codex baxışı düzəlişləri', () => {
  it('quraşdırmada sonradan əlavə olunan işçi də main heyəti ilə idarə olunur', async () => {
    const { createOfficeRoster } = await import('../src/living-office.mjs');
    const { TEAM } = await import('../public/team.js');
    const custom = { id: 'xsonradan', name: 'Sonradan', role: 'Test' };
    TEAM.push(custom); // applySetup modul yüklənəndən sonra belə edir
    try {
      const calls = [];
      const base = {
        listActive: () => [], listAlumni: () => [], getAgent: () => null,
        getAnyAgent: id => (id === custom.id ? custom : null),
        hireAgent: async () => { calls.push('base-hire'); }, fireAgent: async () => { calls.push('base-fire'); },
      };
      const hired = new Set([custom.id]);
      const roster = createOfficeRoster(base, {
        hired: () => [...hired], left: () => [],
        hire: async id => { calls.push('main-hire'); hired.add(id); },
        fire: async id => { calls.push('main-fire'); hired.delete(id); },
      });
      assert.deepEqual(roster.listActive().map(a => a.id), [custom.id]);
      await roster.fireAgent(custom.id);
      assert.deepEqual(calls, ['main-fire']);
      assert.equal(roster.getAgent(custom.id), null);
    } finally {
      TEAM.splice(TEAM.indexOf(custom), 1);
    }
  });

  it('müzakirə araşdırmanın textSummary nəticəsini və dayandırma siqnalını istifadə edir', async () => {
    const { createDiscussionRunner } = await import('../src/discussions.mjs');
    const dir = await mkdtemp(path.join(tmpdir(), 'ofis-gaps-disc-'));
    const seen = [];
    const agents = [{ id: 'cmo', name: 'CMO', role: 'Direktor', dept: 'lead' }, { id: 'copy', name: 'Kopi', role: 'Kopirayter', dept: 'creative' }];
    const research = {
      async fetchPublicResearch(topic, urls, signal) {
        seen.push({ urls, hasSignal: signal instanceof AbortSignal });
        return { sources: [], textSummary: 'UNIKAL-ARASDIRMA-XULASESI' };
      },
    };
    const providers = { run: async ({ prompt }) => ({ text: prompt.includes('UNIKAL-ARASDIRMA-XULASESI') ? 'kontekst var' : 'kontekst yox' }) };
    const runner = createDiscussionRunner({
      roster: { listActive: () => agents, getAgent: id => agents.find(a => a.id === id) },
      providers, research, outDir: dir,
    });
    try {
      const d = await runner.start({ topic: 'Büdcə', rounds: 1, includeResearch: true, participantIds: ['cmo', 'copy'] });
      const final = await pollUntil(async () => {
        const cur = typeof runner.get === 'function' ? await runner.get(d.id) : d;
        return ['done', 'error', 'cancelled'].includes(cur?.status) ? cur : null;
      });
      assert.equal(final.status, 'done', final.error);
      assert.match(final.researchContext || '', /UNIKAL-ARASDIRMA-XULASESI/);
      assert.deepEqual(seen, [{ urls: [], hasSignal: true }]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('saxlanmış «Avto-öyrənmə» seçimi yenidən başladanda qorunur', async () => {
    const { createStore } = await import('../src/store.mjs');
    const { writeFile, mkdir } = await import('node:fs/promises');
    for (const [saved, expected] of [[false, false], [true, true], [undefined, null]]) {
      const dir = await mkdtemp(path.join(tmpdir(), 'ofis-gaps-store-'));
      try {
        const dataDir = path.join(dir, 'data');
        await mkdir(dataDir, { recursive: true });
        if (saved !== undefined) await writeFile(path.join(dataDir, 'settings.json'), JSON.stringify({ provider: 'mock', autoStudy: saved }));
        const store = createStore(dir, { dataDir });
        await store.init();
        assert.equal(store.getSavedAutoStudy(), expected);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }
  });
});

describe('markdown linkləri', () => {
  it('dırnaqlı ünvan link olmur (atributdan çıxma cəhdi)', async () => {
    const { renderMarkdown } = await import('../public/js/markdown.js');
    const html = renderMarkdown('[x](https://evil.example/"onclick="alert(1)) və [y](https://ok.example/a?b=1)');
    assert.ok(!html.includes('evil.example'.concat('/&quot;')) || !/<a href="https:\/\/evil/.test(html));
    assert.ok(!/<a href="https:\/\/evil/.test(html), html);
    assert.match(html, /<a href="https:\/\/ok\.example\/a\?b=1"/);
  });
});

describe('Cursor Bugbot düzəlişləri', () => {
  async function makeRunner(providers) {
    const { createCampaignRunner } = await import('../src/campaigns.mjs');
    const { TEAM } = await import('../public/team.js');
    const dir = await mkdtemp(path.join(tmpdir(), 'ofis-gaps-bug-'));
    const saved = new Map();
    const store = {
      async saveCampaign(c) { saved.set(c.id, c); await new Promise(r => setTimeout(r, 5)); },
      getCampaign: id => saved.get(id) || null, getActiveCampaign: () => null, listCampaigns: () => [...saved.values()],
    };
    const byId = Object.fromEntries(TEAM.map(t => [t.id, t]));
    return { runner: createCampaignRunner({ store, memory: null, providers, outDir: dir, byId }), saved, dir };
  }

  it('dalğada bir addım xəta verəndə qalan model çağırışları dayandırılır, kampaniya «error» olur', async () => {
    const aborted = [];
    const providers = {
      async run({ agentId, signal }) {
        if (agentId === 'marketer') throw new Error('Provayder xətası');
        await new Promise((resolve, reject) => signal.addEventListener('abort', () => { aborted.push(agentId); reject(signal.reason); }, { once: true }));
        return { text: 'gec' };
      },
    };
    const { runner, saved, dir } = await makeRunner(providers);
    try {
      const camp = await runner.start({ templateId: 'seo-growth', brief: { name: 'Xəta' }, pauseAtCheckpoints: false });
      const c = await pollUntil(() => ['error', 'cancelled', 'done'].includes(saved.get(camp.id)?.status) && saved.get(camp.id));
      assert.equal(c.status, 'error');
      assert.match(c.error, /Provayder xətası/);
      assert.deepEqual(aborted, ['seo'], 'eyni dalğadakı SEO çağırışı dayandırılmalıdır');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('eyni anda iki kampaniya başlamır', async () => {
    const providers = { run: async ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })) };
    const { runner, dir } = await makeRunner(providers);
    try {
      const results = await Promise.allSettled([
        runner.start({ templateId: 'seo-growth', brief: { name: 'Bir' } }),
        runner.start({ templateId: 'seo-growth', brief: { name: 'İki' } }),
      ]);
      assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
      assert.equal(results.find(r => r.status === 'rejected').reason.status, 409);
      const ok = results.find(r => r.status === 'fulfilled').value;
      await runner.cancel(ok.id);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('panel: buraxılan addım «skipped» qalır, öyrənmə hadisəsi yazılan formu silmir, araşdırma xətası görünür', async () => {
    const src = await readFile(path.join(ROOT, 'public/js/living-office.js'), 'utf8');
    assert.match(src, /s\.status = ev\.skipped \? 'skipped' : 'done'/);
    assert.match(src, /state\.tab === 'learning' && !isTypingInLab\(\)\) loadLearningData\(\);\n    return;/);
    assert.match(src, /ev\.phase === 'error' \|\| ev\.phase === 'cancelled'\) \{\n      toast\(/);
  });
});

describe('Cursor Bugbot: dalğa xətası və ləğv', () => {
  async function makeRunner(providers) {
    const { createCampaignRunner } = await import('../src/campaigns.mjs');
    const { TEAM } = await import('../public/team.js');
    const dir = await mkdtemp(path.join(tmpdir(), 'ofis-gaps-bug2-'));
    const saved = new Map();
    const events = [];
    const store = {
      async saveCampaign(c) { saved.set(c.id, c); },
      getCampaign: id => saved.get(id) || null, getActiveCampaign: () => null, listCampaigns: () => [...saved.values()],
    };
    const byId = Object.fromEntries(TEAM.map(t => [t.id, t]));
    const runner = createCampaignRunner({ store, memory: null, providers, outDir: dir, byId, emit: ev => events.push(ev) });
    return { runner, saved, events, dir };
  }
  const terminal = (events, id) => events.filter(e => e.campaignId === id && ['error', 'cancelled', 'done'].includes(e.phase)).map(e => e.phase);

  it('xətadan sonra gec bitən addım «done» olmur, yalnız bir «error» hadisəsi var', async () => {
    const providers = {
      async run({ agentId }) {
        if (agentId === 'marketer') throw new Error('Provayder xətası');
        await new Promise(r => setTimeout(r, 60)); // siqnala baxmayan yavaş addım
        return { text: 'gec cavab' };
      },
    };
    const { runner, saved, events, dir } = await makeRunner(providers);
    try {
      const camp = await runner.start({ templateId: 'seo-growth', brief: { name: 'Gec' }, pauseAtCheckpoints: false });
      await pollUntil(() => terminal(events, camp.id).length);
      await new Promise(r => setTimeout(r, 100));
      const c = saved.get(camp.id);
      assert.equal(c.status, 'error');
      assert.notEqual(c.steps.find(s => s.agentId === 'seo').status, 'done');
      assert.deepEqual(terminal(events, camp.id), ['error']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('xəta pəncərəsində Rəhbərin ləğvi qalır, «error» onu üstələmir', async () => {
    let release;
    const slow = new Promise(r => { release = r; });
    const providers = {
      async run({ agentId }) {
        if (agentId === 'marketer') throw new Error('Provayder xətası');
        await slow;
        return { text: 'gec' };
      },
    };
    const { runner, saved, events, dir } = await makeRunner(providers);
    try {
      const camp = await runner.start({ templateId: 'seo-growth', brief: { name: 'Ləğv' }, pauseAtCheckpoints: false });
      await new Promise(r => setTimeout(r, 20)); // marketer artıq xəta verib, seo hələ işləyir
      await runner.cancel(camp.id);
      release();
      await new Promise(r => setTimeout(r, 50));
      assert.equal(saved.get(camp.id).status, 'cancelled');
      assert.deepEqual(terminal(events, camp.id), ['cancelled']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('Cursor Bugbot: dalğa xətası düzəlişi kəsmir', () => {
  it('başqa dalğadakı addım xətası gedən düzəlişi (revise) dayandırmır', async () => {
    const { createCampaignRunner } = await import('../src/campaigns.mjs');
    const { TEAM } = await import('../public/team.js');
    const dir = await mkdtemp(path.join(tmpdir(), 'ofis-gaps-rev-'));
    const saved = new Map();
    const store = {
      async saveCampaign(c) { saved.set(c.id, c); },
      getCampaign: id => saved.get(id) || null, getActiveCampaign: () => null, listCampaigns: () => [...saved.values()],
    };
    let marketerCalls = 0;
    let failStrateg;
    const strategGate = new Promise(r => { failStrateg = r; });
    const providers = {
      async run({ agentId, signal }) {
        if (agentId === 'marketer' && ++marketerCalls === 2) {
          // düzəliş: dalğa xətasından sonra bitir; siqnal kəsilsə rədd olur
          await new Promise((resolve, reject) => {
            signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
            setTimeout(resolve, 60);
          });
          return { text: 'Düzəldilmiş bazar analizi' };
        }
        if (agentId === 'strateg') { await strategGate; throw new Error('Strateq xətası'); }
        if (['copy', 'uiux'].includes(agentId)) {
          await new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason), { once: true }));
        }
        return { text: `${agentId} nəticəsi` };
      },
    };
    const byId = Object.fromEntries(TEAM.map(t => [t.id, t]));
    const runner = createCampaignRunner({ store, memory: null, providers, outDir: dir, byId });
    try {
      const camp = await runner.start({ templateId: 'seo-growth', brief: { name: 'Düzəliş' }, pauseAtCheckpoints: false });
      await pollUntil(() => saved.get(camp.id)?.steps.find(s => s.agentId === 'marketer')?.status === 'done');
      const revising = runner.reviseStep(camp.id, 'marketer', 'Rəqib qiymətlərini əlavə et');
      failStrateg();
      const res = await revising;
      assert.match(res.step?.output || res.output || '', /Düzəldilmiş/);
      await pollUntil(() => ['error', 'done', 'cancelled'].includes(saved.get(camp.id)?.status));
      assert.equal(saved.get(camp.id).status, 'error');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
