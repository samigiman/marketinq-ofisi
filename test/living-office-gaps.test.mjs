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
