// Living Office boşluqları: v2 kampaniya hadisələri main panelə qarışmır, AI Lab main xərc limiti
// və növbəsindən keçir, main işçi siyahısı ilə sinxrondur, 3D ofis üçün hadisələr göndərilir.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
