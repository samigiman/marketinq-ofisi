import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

import { createServer } from '../server.mjs';
import { createMemory, distill } from '../memory.mjs';
import { readContextFiles, parseKpiCsv, formatKpiContext } from '../src/tools.mjs';
import { createLearningEngine } from '../src/learning.mjs';
import { isSafePublicUrl } from '../src/research.mjs';
import { escapeHtml, renderMarkdown } from '../public/js/markdown.js';
import { TEAM } from '../public/team.js';

function rawRequest(port, { method = 'GET', path: reqPath = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, method, path: reqPath, headers },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          if ((res.headers['content-type'] || '').includes('application/json')) {
            try {
              json = JSON.parse(text);
            } catch {
              json = null;
            }
          }
          resolve({ status: res.statusCode, headers: res.headers, text, json });
        });
      },
    );
    req.on('error', reject);
    if (body !== undefined) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body));
    }
    req.end();
  });
}

function apiJson(port, method, reqPath, body) {
  const headers = {};
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  return rawRequest(port, { method, path: reqPath, headers, body });
}

function readFirstSseEvent(port, reqPath = '/api/events', timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let buf = '';
    let req;
    let resRef;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { resRef?.destroy(); } catch {}
      try { req?.destroy(); } catch {}
      reject(new Error('SSE event vaxt aşımı'));
    }, timeoutMs);

    req = http.request({ hostname: '127.0.0.1', port, method: 'GET', path: reqPath }, (res) => {
      resRef = res;
      if (res.statusCode !== 200) {
        settled = true;
        clearTimeout(timer);
        res.destroy();
        reject(new Error(`Gözlənilməyən SSE statusu: ${res.statusCode}`));
        return;
      }
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        const sepIdx = buf.indexOf('\n\n');
        if (sepIdx >= 0 && !settled) {
          const block = buf.slice(0, sepIdx);
          const dataLines = block
            .split('\n')
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim());
          if (dataLines.length > 0) {
            settled = true;
            clearTimeout(timer);
            try {
              const parsed = JSON.parse(dataLines.join('\n'));
              res.destroy();
              req.destroy();
              resolve(parsed);
            } catch (err) {
              res.destroy();
              req.destroy();
              reject(err);
            }
          }
        }
      });
      res.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });
    });
    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
    req.end();
  });
}

async function pollUntil(fn, { timeoutMs = 15000, intervalMs = 80, label = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastVal;
  while (Date.now() < deadline) {
    lastVal = await fn();
    if (lastVal) return lastVal;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Vaxt aşımı (${timeoutMs}ms): ${label}`);
}

async function createIsolatedServer() {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'mq-test-'));
  const outDir = path.join(tmpDir, 'outputs');
  const dataDir = path.join(tmpDir, 'data');
  const memoryDir = path.join(tmpDir, 'yaddas');
  const workDir = path.join(tmpDir, '.agent-workdir');
  const companyMdPath = path.join(tmpDir, 'company.md');

  const srv = await createServer({
    port: 0,
    forceMock: true,
    enableRuflo: false,
    autoStudy: false,
    outDir,
    dataDir,
    memoryDir,
    workDir,
    companyMdPath,
  });
  await srv.start();
  return { tmpDir, outDir, dataDir, memoryDir, srv, port: srv.getPort() };
}

/* ============================================================
   UNIT TESTLƏR
   ============================================================ */

describe('Unit: memory.mjs', () => {
  let tmpDir;

  before(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), 'mq-mem-'));
  });

  after(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('distill() extracts structured headings, bullets, next step, and lesson priority', () => {
    const doc = [
      '# Q1 Strategiya',
      '',
      'Ümumi giriş cümləsi.',
      '- Hədəf auditoriya: Bakı gəncləri',
      '- Əsas kanal: Instagram Reels',
      '',
      'Növbəti addım: Brifi təsdiqləyin.',
    ].join('\n');

    const workSummary = distill(doc, 'is');
    assert.match(workSummary, /Q1 Strategiya/);
    assert.match(workSummary, /Hədəf auditoriya: Bakı gəncləri/);
    assert.match(workSummary, /Növbəti addım: Brifi təsdiqləyin/);

    const lessonSummary = distill(doc, 'ders');
    assert.ok(lessonSummary.startsWith('Növbəti addım: Brifi təsdiqləyin'));
  });

  it('skips corrupted JSONL lines, supports Azerbaijani BM25 recall and shared memory', async () => {
    const memoryDir = path.join(tmpDir, 'yaddas');
    const mem = createMemory(tmpDir, { memoryDir, enableRuflo: false });
    await mem.init();

    // Zədələnmiş sətirlər əlavə edirik
    await writeFile(
      path.join(memoryDir, 'cmo.jsonl'),
      [
        '{"t":1000,"kind":"is","workspaceId":"default","text":"Şəhər mərkəzində açılış kampaniyası və büdcə planı."}',
        '{corrupted json line!!!',
        '   ',
        'not-json-at-all',
        '{"t":2000,"kind":"qeyd","workspaceId":"other-ws","text":"Başqa iş sahəsinin gizli məlumatı."}',
      ].join('\n') + '\n',
      'utf8',
    );
    await writeFile(
      path.join(memoryDir, '_shared.jsonl'),
      [
        '{broken-shared-line',
        JSON.stringify({
          t: 3000,
          kind: 'kampaniya',
          workspaceId: 'default',
          agentId: 'seo',
          text: 'Orqanik axtarış və əlaqəli açar sözlər üzrə ortaq qeyd.',
        }),
      ].join('\n') + '\n',
      'utf8',
    );

    const rec = await mem.recent('cmo', 10, { workspaceId: 'default' });
    assert.equal(rec.length, 1);
    assert.match(rec[0].text, /açılış kampaniyası/);

    // Azərbaycan əlifbası normallaşdırması ilə BM25 recall (seher/acilis -> Şəhər/açılış)
    const foundOwn = await mem.recall('cmo', 'seher acilis budce', 4, { workspaceId: 'default' });
    assert.equal(foundOwn.length, 1);
    assert.match(foundOwn[0], /Şəhər mərkəzində açılış/);

    // Başqa iş sahəsinin xatirəsi sızmamalıdır
    const crossWs = await mem.recall('cmo', 'gizli melumat', 4, { workspaceId: 'default' });
    assert.equal(crossWs.length, 0);

    // Ortaq yaddaş digər agentlər tərəfindən recall edilə bilməlidir
    const foundShared = await mem.recall('cmo', 'orqanik axtaris acar sozler', 4, { workspaceId: 'default' });
    assert.equal(foundShared.length, 1);
    assert.match(foundShared[0], /Orqanik axtarış/);

    await mem.remember('marketer', 'Rəhbər düzəliş istədi: daha çox rəqəm əlavə et', 'ders', {
      lesson: true,
      shared: true,
      workspaceId: 'default',
    });

    const lessons = await mem.lessons('marketer', 5, 'default');
    assert.equal(lessons.length, 1);
    assert.equal(lessons[0].kind, 'ders');

    const shared = await mem.recentShared(5, 'default');
    assert.equal(shared.length, 2);
    assert.equal(shared[1].agentId, 'marketer');
  });
});

describe('Unit: public/js/markdown.js', () => {
  it('escapes raw HTML / XSS payloads safely', () => {
    assert.equal(escapeHtml('<script>alert("xss")</script>'), '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    const html = renderMarkdown('Salam <img src=x onerror="alert(1)"> & <script>evil()</script>');
    assert.ok(!html.includes('<script>'));
    assert.ok(!html.includes('<img'));
    assert.ok(html.includes('&lt;script&gt;evil()&lt;/script&gt;'));
    assert.ok(html.includes('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'));
  });

  it('renders Markdown tables with alignments', () => {
    const md = [
      '| Kanal | Büdcə | ROAS |',
      '| :--- | :---: | ---: |',
      '| Meta Ads | 1200 AZN | 4.2x |',
      '| Google | 800 AZN | 3.5x |',
    ].join('\n');

    const html = renderMarkdown(md);
    assert.match(html, /^<table><thead><tr>/);
    assert.ok(html.includes('<th style="text-align:left">Kanal</th>'));
    assert.ok(html.includes('<th style="text-align:center">Büdcə</th>'));
    assert.ok(html.includes('<th style="text-align:right">ROAS</th>'));
    assert.ok(html.includes('<td style="text-align:left">Meta Ads</td>'));
    assert.ok(html.includes('<td style="text-align:right">4.2x</td>'));
  });

  it('blocks javascript: and non-http links while preserving safe https links', () => {
    const md = [
      '[Pis link](javascript:alert(1))',
      '[Data link](data:text/html,<script>alert(1)</script>)',
      '[Təhlükəsiz link](https://example.com/docs)',
    ].join('\n');

    const html = renderMarkdown(md);
    assert.ok(!html.includes('javascript:'));
    assert.ok(!html.includes('data:text/html'));
    assert.ok(html.includes('Pis link'));
    assert.ok(html.includes('<a href="https://example.com/docs" target="_blank" rel="noopener noreferrer">Təhlükəsiz link</a>'));
  });
});

describe('Unit: src/tools.mjs', () => {
  let tmpDir;

  before(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), 'mq-tools-'));
  });

  after(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('readContextFiles safely reads .md files inside outDir and ignores traversal/non-md', async () => {
    const outDir = path.join(tmpDir, 'outputs');
    await mkdir(path.join(outDir, 'tapsiriqlar'), { recursive: true });
    await writeFile(path.join(outDir, 'tapsiriqlar', 'plan.md'), '# Plan\n\nƏsas məzmun', 'utf8');
    await writeFile(path.join(outDir, 'tapsiriqlar', 'secret.txt'), 'gizli', 'utf8');
    await writeFile(path.join(tmpDir, 'outside.md'), 'kənar fayl', 'utf8');

    const res = await readContextFiles(outDir, [
      '../outside.md',
      'tapsiriqlar/secret.txt',
      'tapsiriqlar/plan.md',
      'tapsiriqlar/plan.md', // dublikat
    ]);
    assert.deepEqual(res.files, ['tapsiriqlar/plan.md']);
    assert.match(res.text, /Əsas məzmun/);
    assert.ok(!res.text.includes('kənar fayl'));
    assert.ok(!res.text.includes('gizli'));
  });

  it('parseKpiCsv and formatKpiContext parse multi-delimiter KPI metrics', () => {
    const csv = [
      'Tarix;Əhatə;Klik;Xərc;Gəlir;Müraciət',
      '2026-01-01;10000;250;500 AZN;2000 AZN;25',
      '2026-01-02;15000;500;500 AZN;2500 AZN;35',
    ].join('\n');

    const kpi = parseKpiCsv(csv);
    assert.equal(kpi.source, 'csv');
    assert.equal(kpi.reach, 25000);
    assert.equal(kpi.clicks, 750);
    assert.equal(kpi.spend, 1000);
    assert.equal(kpi.revenue, 4500);
    assert.equal(kpi.leads, 60);
    assert.equal(kpi.ctr, 3);
    assert.equal(kpi.roas, 4.5);
    assert.equal(kpi.rows, 2);

    const ctx = formatKpiContext(kpi);
    assert.match(ctx, /CSV idxalı/);
    assert.match(ctx, /ROAS: 4\.5x/);
  });
});

/* ============================================================
   SERVER İNTEQRASİYA TESTLƏRİ
   ============================================================ */

describe('Server Integration: Security, Health, Static & SSE', () => {
  let env;

  before(async () => {
    env = await createIsolatedServer();
  });

  after(async () => {
    await env.srv.stop();
    await rm(env.tmpDir, { recursive: true, force: true });
  });

  it('rejects POST /api/campaign without Content-Type: application/json with 415', async () => {
    const res = await rawRequest(env.port, {
      method: 'POST',
      path: '/api/campaign',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ templateId: 'seo-growth', name: 'Test' }),
    });
    assert.equal(res.status, 415);
  });

  it('blocks POST /api/task with evil Origin or cross-site Sec-Fetch-Site with 403', async () => {
    const evilOrigin = await rawRequest(env.port, {
      method: 'POST',
      path: '/api/task',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
      },
      body: JSON.stringify({ agentId: 'cmo', text: 'Test' }),
    });
    assert.equal(evilOrigin.status, 403);

    const crossSite = await rawRequest(env.port, {
      method: 'POST',
      path: '/api/task',
      headers: {
        'content-type': 'application/json',
        'sec-fetch-site': 'cross-site',
      },
      body: JSON.stringify({ agentId: 'cmo', text: 'Test' }),
    });
    assert.equal(crossSite.status, 403);
  });

  it('prevents path traversal on GET /api/output and returns 400 on malformed URI', async () => {
    const pkgTraversal = await rawRequest(env.port, {
      method: 'GET',
      path: '/api/output?f=../../package.json',
    });
    assert.ok(pkgTraversal.status === 404 || pkgTraversal.status === 403);
    assert.ok(!pkgTraversal.text.includes('"ruflo"'));

    const mdTraversal = await rawRequest(env.port, {
      method: 'GET',
      path: '/api/output?f=../../README.md',
    });
    assert.ok(mdTraversal.status === 404 || mdTraversal.status === 403);

    const badUri = await rawRequest(env.port, {
      method: 'GET',
      path: '/%E0%A4%A',
    });
    assert.equal(badUri.status, 400);
  });

  it('serves /api/health, static assets, and SSE initial snapshot', async () => {
    const health = await apiJson(env.port, 'GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.mode, 'mock');
    assert.equal(health.json.agents, 24);

    const staticPaths = [
      '/',
      '/js/app.js',
      '/js/ui.js',
      '/js/office.js',
      '/js/agent.js',
      '/js/scene.js',
      '/js/markdown.js',
      '/live.js',
    ];
    for (const p of staticPaths) {
      const res = await rawRequest(env.port, { method: 'GET', path: p });
      assert.equal(res.status, 200, `Statik fayl 200 qaytarmalıdır: ${p}`);
      assert.ok(res.text.length > 0, `Statik fayl boş olmamalıdır: ${p}`);
    }

    const snapshot = await readFirstSseEvent(env.port, '/api/events');
    assert.equal(snapshot.type, 'snapshot');
    assert.ok(Array.isArray(snapshot.workspaces));
    assert.ok(Array.isArray(snapshot.kanban));
    assert.ok(snapshot.kpi && typeof snapshot.kpi === 'object');
    assert.ok(snapshot.usage && typeof snapshot.usage === 'object');
  });
});

describe('Server Integration: Workspaces, Chats, KPI & CSV', () => {
  let env;

  before(async () => {
    env = await createIsolatedServer();
  });

  after(async () => {
    await env.srv.stop();
    await rm(env.tmpDir, { recursive: true, force: true });
  });

  it('lists default workspace, creates/switches/deletes workspaces, and refuses deleting the last one', async () => {
    const initial = await apiJson(env.port, 'GET', '/api/workspaces');
    assert.equal(initial.status, 200);
    assert.equal(initial.json.activeId, 'default');
    assert.ok(initial.json.workspaces.some((w) => w.id === 'default'));

    // Sonuncu iş sahəsini silməyə icazə verilməməlidir
    const delLast = await apiJson(env.port, 'DELETE', '/api/workspaces/default');
    assert.equal(delLast.status, 400);

    // Yeni iş sahəsi yarat
    const created = await apiJson(env.port, 'POST', '/api/workspaces', {
      name: 'Baku Tech',
      company: 'Baku Tech MMC',
      product: 'SaaS platforma',
      audience: 'KOB-lar',
      tone: 'Peşəkar və aydın',
    });
    assert.equal(created.status, 200);
    const newId = created.json.workspace.id;
    assert.ok(newId);

    // Aktiv iş sahəsini dəyiş
    const activated = await apiJson(env.port, 'POST', '/api/workspaces/active', { id: newId });
    assert.equal(activated.status, 200);
    assert.equal(activated.json.activeWorkspace.id, newId);

    // Sil və default-a qayıtdığını yoxla
    const deleted = await apiJson(env.port, 'DELETE', `/api/workspaces/${newId}`);
    assert.equal(deleted.status, 200);
    assert.equal(deleted.json.ok, true);
    assert.equal(deleted.json.activeWorkspace.id, 'default');
  });

  it('streams chat response, persists messages, and clears chat history', async () => {
    const chatRes = await apiJson(env.port, 'POST', '/api/chat', {
      agentId: 'cmo',
      message: 'Salam Elvin, bu günkü plan nədir?',
      activity: 'Masasında işləyir',
    });
    assert.equal(chatRes.status, 200);
    assert.ok(chatRes.text.trim().length > 0);

    const historyRes = await apiJson(env.port, 'GET', '/api/chat?agentId=cmo');
    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.json.messages.length, 2);
    assert.equal(historyRes.json.messages[0].role, 'me');
    assert.equal(historyRes.json.messages[1].role, 'agent');

    const delRes = await apiJson(env.port, 'DELETE', '/api/chat?agentId=cmo');
    assert.equal(delRes.status, 200);
    assert.equal(delRes.json.ok, true);

    const afterDel = await apiJson(env.port, 'GET', '/api/chat?agentId=cmo');
    assert.equal(afterDel.status, 200);
    assert.equal(afterDel.json.messages.length, 0);
  });

  it('parses realistic CSV KPI and updates manual KPI', async () => {
    const csv = [
      'date,reach,clicks,spend,revenue,leads',
      '2026-02-01,50000,1250,400,1800,45',
      '2026-02-02,75000,2000,600,2700,75',
    ].join('\n');

    const csvRes = await apiJson(env.port, 'POST', '/api/kpi/csv', { csv });
    assert.equal(csvRes.status, 200);
    assert.equal(csvRes.json.kpi.source, 'csv');
    assert.equal(csvRes.json.kpi.reach, 125000);
    assert.equal(csvRes.json.kpi.clicks, 3250);
    assert.equal(csvRes.json.kpi.spend, 1000);
    assert.equal(csvRes.json.kpi.revenue, 4500);
    assert.equal(csvRes.json.kpi.leads, 120);
    assert.equal(csvRes.json.kpi.roas, 4.5);

    const manualRes = await apiJson(env.port, 'POST', '/api/kpi', {
      reach: 90000,
      ctr: 3.1,
      roas: 5.2,
      leads: 310,
      summary: 'Əl ilə yeniləndi',
    });
    assert.equal(manualRes.status, 200);
    assert.equal(manualRes.json.kpi.source, 'manual');
    assert.equal(manualRes.json.kpi.roas, 5.2);
    assert.equal(manualRes.json.kpi.leads, 310);

    const getRes = await apiJson(env.port, 'GET', '/api/kpi');
    assert.equal(getRes.status, 200);
    assert.equal(getRes.json.kpi.leads, 310);
  });
});

describe('Server Integration: Tasks, Kanban, Context Files, Revise & Cancel', () => {
  let env;

  before(async () => {
    env = await createIsolatedServer();
  });

  after(async () => {
    await env.srv.stop();
    await rm(env.tmpDir, { recursive: true, force: true });
  });

  it('creates task, writes .md file, patches Kanban status, attaches contextFiles, revises and records lesson', async () => {
    const createRes = await apiJson(env.port, 'POST', '/api/task', {
      agentId: 'marketer',
      text: 'Yeni məhsul üçün auditoriya personaları hazırla',
    });
    assert.equal(createRes.status, 200);
    const taskId = createRes.json.taskId;
    assert.ok(taskId);

    // Tamamlanmasını gözlə
    const doneTask = await pollUntil(async () => {
      const list = await apiJson(env.port, 'GET', '/api/tasks');
      const found = list.json.tasks.find((t) => t.id === taskId);
      return found && found.status === 'review' ? found : null;
    }, { label: 'task completion' });

    assert.ok(doneTask.outputFile);
    const outAbs = path.join(env.outDir, doneTask.outputFile);
    assert.ok(existsSync(outAbs), 'Tapşırıq .md faylı temp outDir-də yaradılmalıdır');

    // /api/output ilə oxuna bilməlidir
    const readRes = await rawRequest(env.port, {
      method: 'GET',
      path: `/api/output?f=${encodeURIComponent(doneTask.outputFile)}`,
    });
    assert.equal(readRes.status, 200);
    assert.match(readRes.text, /Nigar/);

    // PATCH /api/task/:id ilə statusu yenilə
    const patchDone = await apiJson(env.port, 'PATCH', `/api/task/${taskId}`, { status: 'done' });
    assert.equal(patchDone.status, 200);
    assert.equal(patchDone.json.task.status, 'done');

    const patchReview = await apiJson(env.port, 'PATCH', `/api/task/${taskId}`, { status: 'review' });
    assert.equal(patchReview.status, 200);
    assert.equal(patchReview.json.task.status, 'review');

    // İkinci tapşırıq əvvəlki faylı contextFiles kimi istifadə etsin
    const ctxTaskRes = await apiJson(env.port, 'POST', '/api/task', {
      agentId: 'copy',
      text: 'Auditoriya sənədinə əsasən sloqan yaz',
      contextFiles: [doneTask.outputFile],
    });
    assert.equal(ctxTaskRes.status, 200);
    assert.deepEqual(ctxTaskRes.json.task.contextFiles, [doneTask.outputFile]);

    // Düzəliş (revise) et və yaddaşda 'ders' yarandığını yoxla
    const reviseRes = await apiJson(env.port, 'POST', `/api/task/${taskId}/revise`, {
      feedback: 'Yaş aralığını 25-35 olaraq dəqiqləşdir',
    });
    assert.equal(reviseRes.status, 200);

    const revisedTask = await pollUntil(async () => {
      const list = await apiJson(env.port, 'GET', '/api/tasks');
      const found = list.json.tasks.find((t) => t.id === taskId);
      return found && found.status === 'review' && found.revisions?.length === 1 ? found : null;
    }, { label: 'task revision completion' });

    const revisedMd = await readFile(path.join(env.outDir, revisedTask.outputFile), 'utf8');
    assert.match(revisedMd, /25-35/);

    const agentMemRes = await apiJson(env.port, 'GET', '/api/agent?id=marketer');
    assert.equal(agentMemRes.status, 200);
    assert.ok(agentMemRes.json.lessons.length >= 1);
    assert.equal(agentMemRes.json.lessons[0].kind, 'ders');
    assert.match(agentMemRes.json.lessons[0].text, /25-35/);
  });

  it('cancels an active task cleanly', async () => {
    const createRes = await apiJson(env.port, 'POST', '/api/task', {
      agentId: 'cmo',
      text: 'Uzunmüddətli illik media strategiyasını yaz və bütün kanalları detallı planla',
    });
    assert.equal(createRes.status, 200);
    const taskId = createRes.json.taskId;

    const cancelRes = await apiJson(env.port, 'POST', `/api/task/${taskId}/cancel`);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.json.ok, true);
    assert.equal(cancelRes.json.task.status, 'cancelled');

    await new Promise((r) => setTimeout(r, 150));
    const listRes = await apiJson(env.port, 'GET', '/api/tasks');
    const found = listRes.json.tasks.find((t) => t.id === taskId);
    assert.equal(found.status, 'cancelled');
  });
});

describe('Server Integration: Campaigns (Templates, Waves, Checkpoint, Approve, Revise, Cancel)', () => {
  let env;

  before(async () => {
    env = await createIsolatedServer();
  });

  after(async () => {
    await env.srv.stop();
    await rm(env.tmpDir, { recursive: true, force: true });
  });

  it('returns all 5 templates and full-launch covers all 24 team members', async () => {
    const res = await apiJson(env.port, 'GET', '/api/campaign/templates');
    assert.equal(res.status, 200);
    const templates = res.json.templates;
    assert.equal(templates.length, 5);

    const fullLaunch = templates.find((t) => t.id === 'full-launch');
    assert.ok(fullLaunch);
    const agentIds = new Set(fullLaunch.waves.flatMap((w) => w.steps.map((s) => s.id)));
    assert.equal(agentIds.size, 24);
    for (const member of TEAM) {
      assert.ok(agentIds.has(member.id), `full-launch heyətində ${member.id} olmalıdır`);
    }
  });

  it('runs seo-growth with checkpoint, rejects concurrent 409, approves to 00-tam-kampaniya.md, revises step, and cancels', async () => {
    const startRes = await apiJson(env.port, 'POST', '/api/campaign', {
      templateId: 'seo-growth',
      brief: 'Bahar SEO Böyümə Kampaniyası',
      pauseAtCheckpoints: true,
    });
    assert.equal(startRes.status, 200);
    const campId = startRes.json.campaignId;
    assert.ok(campId);

    // 1-ci dalğadan sonra təsdiq nöqtəsində dayanmalıdır
    const pausedCamp = await pollUntil(async () => {
      const list = await apiJson(env.port, 'GET', '/api/campaigns');
      const found = list.json.campaigns.find((c) => c.id === campId);
      return found && found.status === 'waiting_approval' ? found : null;
    }, { timeoutMs: 15000, label: 'campaign checkpoint pause' });

    assert.equal(pausedCamp.waitingCheckpoint.wave, 0);

    // Aktiv kampaniya varkən ikincisi 409 qaytarmalıdır
    const conflictRes = await apiJson(env.port, 'POST', '/api/campaign', {
      templateId: 'seo-growth',
      brief: 'Paralel İkinci Kampaniya',
    });
    assert.equal(conflictRes.status, 409);

    // Təsdiqlə və tamamlanmasını gözlə
    const approveRes = await apiJson(env.port, 'POST', `/api/campaign/${campId}/approve`, {
      feedback: 'Texniki SEO-ya üstünlük verin',
    });
    assert.equal(approveRes.status, 200);

    const doneCamp = await pollUntil(async () => {
      const list = await apiJson(env.port, 'GET', '/api/campaigns');
      const found = list.json.campaigns.find((c) => c.id === campId);
      return found && found.status === 'done' ? found : null;
    }, { timeoutMs: 20000, label: 'campaign completion' });

    assert.ok(doneCamp.finalFile.endsWith('00-tam-kampaniya.md'));
    const fullMdPath = path.join(env.outDir, doneCamp.finalFile);
    assert.ok(existsSync(fullMdPath));
    const fullMd = await readFile(fullMdPath, 'utf8');
    assert.match(fullMd, /Bahar SEO Böyümə Kampaniyası/);
    assert.match(fullMd, /Texniki SEO-ya üstünlük verin/);

    // Kampaniya addımına düzəliş (revise)
    const reviseRes = await apiJson(env.port, 'POST', `/api/campaign/${campId}/revise`, {
      agentId: 'seo',
      feedback: 'Lokal açar sözləri əlavə et',
    });
    assert.equal(reviseRes.status, 200);
    assert.equal(reviseRes.json.step.revisions.length, 1);
    assert.match(reviseRes.json.step.output, /Lokal açar sözləri əlavə et/);

    const seoMem = await apiJson(env.port, 'GET', '/api/agent?id=seo');
    assert.equal(seoMem.status, 200);
    assert.ok(seoMem.json.lessons.some((l) => l.text.includes('Lokal açar sözləri əlavə et')));

    // Yeni kampaniya başlat və ləğv et (cancel)
    const secondStart = await apiJson(env.port, 'POST', '/api/campaign', {
      templateId: 'seo-growth',
      brief: 'Ləğv ediləcək kampaniya',
      pauseAtCheckpoints: true,
    });
    assert.equal(secondStart.status, 200);
    const secondId = secondStart.json.campaignId;

    const cancelRes = await apiJson(env.port, 'POST', `/api/campaign/${secondId}/cancel`);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.json.campaign.status, 'cancelled');

    await new Promise((r) => setTimeout(r, 150));
    const afterCancel = await apiJson(env.port, 'GET', '/api/campaigns');
    const cancelled = afterCancel.json.campaigns.find((c) => c.id === secondId);
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(afterCancel.json.active, null);
  });
});

/* ============================================================
   FAZA 4: ÖYRƏNMƏ, ARAŞDIRMA, BAZAR, MÜZAKİRƏ VƏ HOT-SWAP TESTLƏRİ
   ============================================================ */

describe('Unit: src/learning.mjs & src/research.mjs', () => {
  let tmpDir;

  before(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), 'mq-learn-'));
  });

  after(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('manages virtual computer files safely, blocks traversal, matches skills via cosine, trains fast MLP, and exports/imports brains', async () => {
    const dataDir = path.join(tmpDir, 'data');
    const engine = createLearningEngine(tmpDir, { dataDir, autoStudy: false });
    await engine.init();

    await engine.ensureAgentComputer({
      id: 'copy',
      name: 'Rəşad',
      role: 'Kopirayter',
      dept: 'content',
      skills: ['Sloqan', 'Mətn'],
    });

    // Fərdi kompüterə fayl yaz və oxu
    const writeRes = await engine.writeComputerFile('copy', 'notes/copy-qeyd.md', '# Başlıq\n\nSloqan və konversiya qeydləri.');
    assert.equal(writeRes.path, 'notes/copy-qeyd.md');
    const readRes = await engine.readComputerFile('copy', 'notes/copy-qeyd.md');
    assert.match(readRes.content, /Sloqan və konversiya qeydləri/);

    // Path traversal və icazəsiz qovluq/uzantı bloklanmalıdır
    await assert.rejects(
      () => engine.writeComputerFile('copy', '../gizli.md', 'bad'),
      (err) => err?.status === 400,
    );
    await assert.rejects(
      () => engine.readComputerFile('copy', 'notes/../../package.json'),
      (err) => err?.status === 400,
    );
    await assert.rejects(
      () => engine.writeComputerFile('copy', 'secret/qeyd.md', 'bad'),
      (err) => err?.status === 400,
    );
    await assert.rejects(
      () => engine.writeComputerFile('copy', 'notes/script.exe', 'bad'),
      (err) => err?.status === 400,
    );

    // Bacarıqlar əlavə et və neyron kosinus uyğunluğunu yoxla
    await engine.addSkill('copy', {
      name: 'TikTok Viral Hook',
      description: 'İlk 3 saniyəlik viral video açılışları yazır',
      instructions: 'Reels və TikTok üçün qısa dinamik hook hazırla.',
      tags: ['tiktok', 'viral', 'reels', 'hook'],
    });
    await engine.addSkill('copy', {
      name: 'Korporativ B2B Email',
      description: 'B2B qərarvericilər üçün rəsmi email ardıcıllığı',
      instructions: 'ROI və görüş dəvəti fokuslu email yaz.',
      tags: ['b2b', 'email', 'linkedin'],
    });

    const rel = await engine.selectRelevantSkills('copy', 'TikTok viral reels hook video ssenarisi', 2);
    assert.equal(rel.skills.length, 2);
    assert.equal(rel.skills[0].name, 'TikTok Viral Hook');
    assert.match(rel.promptBlock, /TikTok Viral Hook/);
    assert.ok(rel.skills[0].score >= rel.skills[1].score);

    // Sürətli micro-SGD trainStep (<25ms) və epochs/xp/level artımı
    const beforeDash = await engine.getAgentDashboard('copy');
    const t0 = performance.now();
    const stepRes = await engine.trainStep('copy', {
      text: 'TikTok kampaniyası üçün 3 fərqli viral hook sınağı uğurla tamamlandı.',
      topic: 'TikTok viral hook',
      skillNames: ['TikTok Viral Hook'],
      reward: 1,
      kind: 'task',
    });
    const elapsedMs = performance.now() - t0;
    assert.ok(elapsedMs < 25, `trainStep 25ms-dən tez bitməlidir (faktiki: ${elapsedMs.toFixed(2)}ms)`);
    assert.equal(stepRes.epochs, beforeDash.epochs + 1);
    assert.equal(stepRes.xp, beforeDash.xp + 15);
    assert.ok(stepRes.level >= 2, '25+ XP-də səviyyə ən azı 2 olmalıdır');

    // Beyin ixracı və idxalı çəkiləri, bacarıqları və qeydləri qorumalıdır
    const bundle = await engine.exportAgentBrain('copy');
    const importRes = await engine.importAgentBrain('copy-clone', bundle);
    assert.equal(importRes.ok, true);
    assert.equal(importRes.dashboard.epochs, stepRes.epochs);
    assert.equal(importRes.dashboard.xp, stepRes.xp);
    assert.equal(importRes.dashboard.level, stepRes.level);

    const clonedNote = await engine.readComputerFile('copy-clone', 'notes/copy-qeyd.md');
    assert.equal(clonedNote.content, readRes.content);

    const clonedSkills = await engine.listSkills('copy-clone');
    assert.ok(clonedSkills.some((s) => s.name === 'TikTok Viral Hook'));

    const embOrig = engine.embed('copy', 'TikTok viral video hook test');
    const embClone = engine.embed('copy-clone', 'TikTok viral video hook test');
    assert.ok(engine.cosine(embOrig, embClone) > 0.9999, 'İdxal edilən çəkilər eyni vektoru verməlidir');
  });

  it('isSafePublicUrl enforces SSRF protection for private, loopback, metadata, and non-HTTP URLs', () => {
    assert.equal(isSafePublicUrl('https://example.com'), true);
    assert.equal(isSafePublicUrl('https://en.wikipedia.org/wiki/Marketing'), true);

    assert.equal(isSafePublicUrl('http://127.0.0.1:8080'), false);
    assert.equal(isSafePublicUrl('http://localhost'), false);
    assert.equal(isSafePublicUrl('http://169.254.169.254/latest'), false);
    assert.equal(isSafePublicUrl('http://192.168.1.1'), false);
    assert.equal(isSafePublicUrl('http://10.0.0.1'), false);
    assert.equal(isSafePublicUrl('file:///etc/passwd'), false);
    assert.equal(isSafePublicUrl('http://[::1]:8080'), false);
    assert.equal(isSafePublicUrl('http://172.16.0.1'), false);
  });
});

describe('Server Integration: Learning, Virtual Computer, Skills & Research', () => {
  let env;

  before(async () => {
    env = await createIsolatedServer();
  });

  after(async () => {
    await env.srv.stop();
    await rm(env.tmpDir, { recursive: true, force: true });
  });

  it('manages agent computer files, custom skills, learning dashboards, and research outputs', async () => {
    // 1. Başlanğıc kompüter qeydləri
    const compInit = await apiJson(env.port, 'GET', '/api/agent/computer?id=copy');
    assert.equal(compInit.status, 200);
    assert.ok(compInit.json.files.some((f) => f.path === 'notes/intro.md'));

    const dashBefore = await apiJson(env.port, 'GET', '/api/agent/dashboard?id=copy');
    assert.equal(dashBefore.status, 200);
    const prevEpochs = dashBefore.json.dashboard.epochs;
    const prevXp = dashBefore.json.dashboard.xp;

    // 2. Xüsusi qeyd yaz -> epoxa və XP artımını yoxla -> sil
    const writeFileRes = await apiJson(env.port, 'POST', '/api/agent/computer/file', {
      agentId: 'copy',
      path: 'notes/custom-study.md',
      content: '# Fərdi Təlim\n\nKonversiya yönümlü başlıq formulları.',
    });
    assert.equal(writeFileRes.status, 200);
    assert.equal(writeFileRes.json.file.path, 'notes/custom-study.md');

    const dashAfter = await apiJson(env.port, 'GET', '/api/agent/dashboard?id=copy');
    assert.equal(dashAfter.status, 200);
    assert.ok(dashAfter.json.dashboard.epochs > prevEpochs);
    assert.ok(dashAfter.json.dashboard.xp > prevXp);

    const delFileRes = await apiJson(env.port, 'DELETE', '/api/agent/computer/file?id=copy&f=notes/custom-study.md');
    assert.equal(delFileRes.status, 200);
    assert.equal(delFileRes.json.ok, true);

    const readDeleted = await apiJson(env.port, 'GET', '/api/agent/computer/file?id=copy&f=notes/custom-study.md');
    assert.equal(readDeleted.status, 404);

    // 3. Bacarıq əlavə et, aktivliyini dəyiş (PATCH) və sil (DELETE)
    const addSkillRes = await apiJson(env.port, 'POST', '/api/agent/skills', {
      agentId: 'copy',
      name: 'Kreativ Başlıq Matrisi',
      description: 'Məhsul səhifələri üçün 3 fərqli başlıq bucağı yaradır',
      instructions: 'Fayda, maraq və təcili çağırış variantları yaz.',
      tags: ['copywriting', 'ab-test'],
    });
    assert.equal(addSkillRes.status, 200);
    const addedSkillId = addSkillRes.json.skill.id;
    assert.ok(addSkillRes.json.skills.some((s) => s.id === addedSkillId));

    const toggleRes = await apiJson(env.port, 'PATCH', '/api/agent/skills', {
      agentId: 'copy',
      skillId: addedSkillId,
      active: false,
    });
    assert.equal(toggleRes.status, 200);
    const toggled = toggleRes.json.skills.find((s) => s.id === addedSkillId);
    assert.equal(toggled.active, false);

    const delSkillRes = await apiJson(env.port, 'DELETE', `/api/agent/skills?id=copy&skillId=${encodeURIComponent(addedSkillId)}`);
    assert.equal(delSkillRes.status, 200);
    assert.ok(!delSkillRes.json.skills.some((s) => s.id === addedSkillId));

    // 4. Ofis miqyaslı öyrənmə paneli
    const officeDash = await apiJson(env.port, 'GET', '/api/learning/dashboard');
    assert.equal(officeDash.status, 200);
    assert.equal(typeof officeDash.json.totalEpochs, 'number');
    assert.ok(officeDash.json.totalEpochs >= 1);
    assert.equal(typeof officeDash.json.ramFootprintMb, 'number');
    assert.ok(officeDash.json.ramFootprintMb > 0);
    assert.ok(Array.isArray(officeDash.json.agents));
    assert.equal(officeDash.json.agents.length, 24);

    // 5. Mock araşdırma (outputs/arasdirmalar/ və agentin computer/research/ qovluğuna yazır)
    const researchRes = await apiJson(env.port, 'POST', '/api/research', {
      agentId: 'seo',
      topic: 'Bakıda SaaS SEO trendləri',
      urls: [],
    });
    assert.equal(researchRes.status, 200);
    assert.equal(researchRes.json.started, true);

    const outItem = await pollUntil(async () => {
      const outs = await apiJson(env.port, 'GET', '/api/outputs');
      return outs.json.find((item) => item.f.startsWith('arasdirmalar/') && item.f.includes('_seo_')) || null;
    }, { timeoutMs: 20000, label: 'research output file' });

    assert.ok(existsSync(path.join(env.outDir, outItem.f)));

    const seoComp = await pollUntil(async () => {
      const comp = await apiJson(env.port, 'GET', '/api/agent/computer?id=seo');
      return comp.json.files.find((f) => f.path.startsWith('research/')) || null;
    }, { timeoutMs: 10000, label: 'research computer file' });

    assert.equal(seoComp.folder, 'research');

    const seoDash = await apiJson(env.port, 'GET', '/api/agent/dashboard?id=seo');
    assert.equal(seoDash.status, 200);
    assert.ok(seoDash.json.dashboard.researchCount >= 1);
  });
});

describe('Server Integration: Roster, Marketplace (Bazar) & Portable Brain', () => {
  let env;

  before(async () => {
    env = await createIsolatedServer();
  });

  after(async () => {
    await env.srv.stop();
    await rm(env.tmpDir, { recursive: true, force: true });
  });

  it('hires from marketplace, runs chat/task for hired agent, publishes/exports/imports .agent.json, and fires to alumni', async () => {
    // 1. İlkin heyət: 24 aktiv işçi
    const initialRoster = await apiJson(env.port, 'GET', '/api/roster');
    assert.equal(initialRoster.status, 200);
    assert.equal(initialRoster.json.active.length, 24);
    assert.equal(initialRoster.json.alumni.length, 0);

    // 2. Bazar siyahısı: 6 hazır təlimli agent
    const mktRes = await apiJson(env.port, 'GET', '/api/marketplace');
    assert.equal(mktRes.status, 200);
    assert.ok(mktRes.json.listings.length >= 6);
    for (const expectedId of ['tiktok-prod', 'b2b-linkedin', 'cro-ecom', 'ai-prompt', 'crisis-pr', 'brand-legal']) {
      assert.ok(mktRes.json.listings.some((l) => l.id === expectedId), `Bazarda ${expectedId} olmalıdır`);
    }

    // 3. 'tiktok-prod' agentini işə götür -> 25 aktiv işçi, starter bacarıqlar/qeydlər/XP
    const hireRes = await apiJson(env.port, 'POST', '/api/marketplace/hire', { listingId: 'tiktok-prod' });
    assert.equal(hireRes.status, 200);
    assert.equal(hireRes.json.agent.id, 'tiktok-prod');
    assert.ok(hireRes.json.dashboard.xp >= 360);
    assert.ok(hireRes.json.dashboard.skillsCount >= 3);
    assert.ok(hireRes.json.dashboard.computerFilesCount >= 2);

    const rosterAfterHire = await apiJson(env.port, 'GET', '/api/roster');
    assert.equal(rosterAfterHire.json.active.length, 25);

    const hiredComp = await apiJson(env.port, 'GET', '/api/agent/computer?id=tiktok-prod');
    assert.equal(hiredComp.status, 200);
    assert.ok(hiredComp.json.files.some((f) => f.path.includes('tiktok-hook-formullari.md')));

    // İşə götürülən agent dərhal chat və task-da işləməlidir
    const chatRes = await apiJson(env.port, 'POST', '/api/chat', {
      agentId: 'tiktok-prod',
      message: 'Salam Nərgiz, yeni video hook fikrin varmı?',
    });
    assert.equal(chatRes.status, 200);
    assert.ok(chatRes.text.trim().length > 0);

    const taskRes = await apiJson(env.port, 'POST', '/api/task', {
      agentId: 'tiktok-prod',
      text: 'Yeni məhsul üçün 3 saniyəlik TikTok ssenarisi yaz',
    });
    assert.equal(taskRes.status, 200);
    const hiredTaskId = taskRes.json.taskId;
    const hiredTaskDone = await pollUntil(async () => {
      const list = await apiJson(env.port, 'GET', '/api/tasks');
      const found = list.json.tasks.find((t) => t.id === hiredTaskId);
      return found && found.status === 'review' ? found : null;
    }, { label: 'hired agent task completion' });
    assert.ok(existsSync(path.join(env.outDir, hiredTaskDone.outputFile)));

    // 4. Publish + Export + Import (.agent.json)
    const pubRes = await apiJson(env.port, 'POST', '/api/marketplace/publish', {
      agentId: 'copy',
      pitch: 'Sınaqdan keçmiş Kopirayter paketi',
      author: 'QA Komandası',
      priceLabel: 'Pulsuz',
    });
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.json.listing.agent.id, 'copy');

    const expRes = await apiJson(env.port, 'GET', '/api/marketplace/export?id=copy');
    assert.equal(expRes.status, 200);
    assert.equal(expRes.json.format, 'marketinq-hq-agent-v1');
    assert.equal(expRes.json.agent.id, 'copy');
    assert.ok(expRes.json.brain && expRes.json.brain.weights);

    const modifiedBundle = structuredClone(expRes.json);
    modifiedBundle.agent.id = 'copy-imported';
    modifiedBundle.agent.name = 'İdxal Rəşad';
    modifiedBundle.brain.skills = [
      ...(modifiedBundle.brain.skills || []),
      {
        id: 'idxal-ustaliq',
        name: 'İdxal Edilmiş Sloqan Ustalığı',
        description: 'Portativ beyindən gələn xüsusi bacarıq',
        instructions: 'Həmişə qısa və ritmik sloqanlar yaz.',
        tags: ['sloqan', 'idxal'],
        level: 3,
        xp: 25,
        active: true,
        source: 'import',
      },
    ];
    modifiedBundle.lessons = [
      ...(modifiedBundle.lessons || []),
      {
        text: 'Dərs: hər sloqanın altında ölçülən CTA olmalıdır',
        kind: 'ders',
        workspaceId: 'default',
      },
    ];

    const impRes = await apiJson(env.port, 'POST', '/api/marketplace/import', {
      bundle: modifiedBundle,
      autoHire: true,
    });
    assert.equal(impRes.status, 200);
    assert.equal(impRes.json.agent.id, 'copy-imported');

    const impSkills = await apiJson(env.port, 'GET', '/api/agent/skills?id=copy-imported');
    assert.equal(impSkills.status, 200);
    assert.ok(impSkills.json.skills.some((s) => s.name === 'İdxal Edilmiş Sloqan Ustalığı'));

    const impMem = await apiJson(env.port, 'GET', '/api/agent?id=copy-imported');
    assert.equal(impMem.status, 200);
    assert.ok(impMem.json.lessons.some((l) => l.text.includes('ölçülən CTA')));

    // 5. İşdən çıxar (fire) -> alumni-yə köçür, aktiv say azalır, task/agent marşrutları rədd edilir
    const fireRes = await apiJson(env.port, 'POST', '/api/roster/copy-imported/fire', {
      reason: 'Layihə tamamlandı',
    });
    assert.equal(fireRes.status, 200);
    assert.equal(fireRes.json.agent.id, 'copy-imported');
    assert.ok(fireRes.json.agent.firedAt);

    const rosterAfterFire = await apiJson(env.port, 'GET', '/api/roster');
    assert.equal(rosterAfterFire.json.active.length, 25);
    assert.ok(rosterAfterFire.json.alumni.some((a) => a.id === 'copy-imported'));

    const firedTaskRes = await apiJson(env.port, 'POST', '/api/task', {
      agentId: 'copy-imported',
      text: 'İşdən çıxarılmış agentə tapşırıq',
    });
    assert.ok(firedTaskRes.status === 400 || firedTaskRes.status === 404);

    const firedAgentRes = await apiJson(env.port, 'GET', '/api/agent?id=copy-imported');
    assert.equal(firedAgentRes.status, 404);

    const missingCompRes = await apiJson(env.port, 'GET', '/api/agent/computer?id=olmayan-agent');
    assert.equal(missingCompRes.status, 404);
  });
});

describe('Server Integration: Multi-Agent Discussions & 1-on-1 Consult', () => {
  let env;

  before(async () => {
    env = await createIsolatedServer();
  });

  after(async () => {
    await env.srv.stop();
    await rm(env.tmpDir, { recursive: true, force: true });
  });

  it('runs a multi-agent debate to proposal output, cancels an active debate, and supports 1-on-1 consults', async () => {
    const dashCopyBefore = await apiJson(env.port, 'GET', '/api/agent/dashboard?id=copy');
    const copyDiscBefore = dashCopyBefore.json.dashboard.discussions;

    // 1. Çox-agentli müzakirə başlat (rounds: 1)
    const startRes = await apiJson(env.port, 'POST', '/api/discussion', {
      topic: 'Yay kampaniyası üçün SEO və Kopiraytinq sinxronizasiyası',
      goal: 'Orqanik CTR və landing konversiyasını artırmaq',
      participantIds: ['cmo', 'copy', 'seo'],
      rounds: 1,
      includeResearch: false,
    });
    assert.equal(startRes.status, 200);
    const discId = startRes.json.discussionId;
    assert.ok(discId);

    const doneDisc = await pollUntil(async () => {
      const listRes = await apiJson(env.port, 'GET', '/api/discussions');
      const found = listRes.json.discussions.find((d) => d.id === discId);
      return found && found.status === 'done' ? found : null;
    }, { timeoutMs: 15000, label: 'discussion completion' });

    assert.equal(doneDisc.messages.length, doneDisc.participants.length);
    for (const pId of doneDisc.participants) {
      assert.ok(doneDisc.messages.some((m) => m.agentId === pId), `İştirakçı ${pId} çıxış etməlidir`);
    }
    assert.ok(doneDisc.proposalFile.startsWith('muzakireler/'));
    assert.ok(existsSync(path.join(env.outDir, doneDisc.proposalFile)));

    const outsRes = await apiJson(env.port, 'GET', '/api/outputs');
    assert.ok(outsRes.json.some((item) => item.f === doneDisc.proposalFile));

    for (const pId of doneDisc.participants) {
      const pDash = await apiJson(env.port, 'GET', `/api/agent/dashboard?id=${pId}`);
      assert.equal(pDash.status, 200);
      assert.ok(pDash.json.dashboard.discussions >= 1);
    }
    const dashCopyAfter = await apiJson(env.port, 'GET', '/api/agent/dashboard?id=copy');
    assert.equal(dashCopyAfter.json.dashboard.discussions, copyDiscBefore + 1);

    // 2. Aktiv müzakirəni ləğv et (cancel)
    const cancelStart = await apiJson(env.port, 'POST', '/api/discussion', {
      topic: 'Uzunmüddətli illik məzmun strategiyası müzakirəsi',
      participantIds: ['cmo', 'copy', 'seo', 'smm'],
      rounds: 3,
      includeResearch: false,
    });
    assert.equal(cancelStart.status, 200);
    const cancelId = cancelStart.json.discussionId;

    const cancelRes = await apiJson(env.port, 'POST', `/api/discussion/${cancelId}/cancel`);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.json.ok, true);
    assert.equal(cancelRes.json.discussion.status, 'cancelled');

    await new Promise((r) => setTimeout(r, 150));
    const afterCancelList = await apiJson(env.port, 'GET', '/api/discussions');
    const cancelledDisc = afterCancelList.json.discussions.find((d) => d.id === cancelId);
    assert.equal(cancelledDisc.status, 'cancelled');

    // 3. 1-ə-1 konsultasiya (copy -> seo)
    const consultRes = await apiJson(env.port, 'POST', '/api/consult', {
      fromAgentId: 'copy',
      toAgentId: 'seo',
      question: 'Landing səhifə H1 başlığında əsas açar sözü necə yerləşdirək?',
    });
    assert.equal(consultRes.status, 200);
    assert.ok(typeof consultRes.json.answer === 'string' && consultRes.json.answer.trim().length > 0);
    assert.ok(consultRes.json.usage && typeof consultRes.json.usage === 'object');

    const copyMem = await apiJson(env.port, 'GET', '/api/agent?id=copy');
    assert.equal(copyMem.status, 200);
    assert.ok(copyMem.json.memories.some((m) => m.kind === 'konsultasiya'));
  });
});

describe('Server Integration: Runtime Model / API Hot-Swap', () => {
  let env;

  before(async () => {
    env = await createIsolatedServer();
  });

  after(async () => {
    await env.srv.stop();
    await rm(env.tmpDir, { recursive: true, force: true });
  });

  it('hot-swaps provider/model/API keys without exposing secrets in settings or SSE snapshot, then switches back to mock', async () => {
    const secretKey = 'sk-test-secret-9999';

    const postRes = await apiJson(env.port, 'POST', '/api/settings', {
      provider: 'openai',
      model: 'gpt-4o',
      chatModel: 'gpt-4o-mini',
      apiKeys: { openai: secretKey },
      agentModels: { copy: 'gemini:gemini-2.5-flash' },
    });
    assert.equal(postRes.status, 200);
    assert.equal(postRes.json.settings.provider, 'openai');
    assert.equal(postRes.json.settings.model, 'gpt-4o');
    assert.equal(postRes.json.settings.chatModel, 'gpt-4o-mini');
    assert.equal(postRes.json.settings.hasOpenaiKey, true);
    assert.ok(postRes.json.settings.maskedKeys.openai.length > 0);
    assert.ok(!postRes.json.settings.maskedKeys.openai.includes(secretKey));
    assert.ok(!postRes.text.includes(secretKey));
    assert.equal(postRes.json.settings.agentModels.copy, 'gemini:gemini-2.5-flash');
    assert.equal(postRes.json.status.provider, 'openai');
    assert.equal(postRes.json.status.mode, 'live');

    // GET /api/settings açarı maskalamalıdır
    const getRes = await apiJson(env.port, 'GET', '/api/settings');
    assert.equal(getRes.status, 200);
    assert.equal(getRes.json.settings.hasOpenaiKey, true);
    assert.ok(!getRes.json.settings.maskedKeys.openai.includes(secretKey));
    assert.ok(!getRes.text.includes(secretKey));

    // GET /api/events ilkin snapshot açarı maskalamalıdır
    const snapshot = await readFirstSseEvent(env.port, '/api/events');
    assert.equal(snapshot.type, 'snapshot');
    assert.equal(snapshot.provider, 'openai');
    assert.equal(snapshot.model, 'gpt-4o');
    assert.equal(snapshot.settings.hasOpenaiKey, true);
    assert.ok(!snapshot.settings.maskedKeys.openai.includes(secretKey));
    assert.ok(!JSON.stringify(snapshot).includes(secretKey));

    // Mock rejiminə geri qayıt
    const backRes = await apiJson(env.port, 'POST', '/api/settings', {
      provider: 'mock',
    });
    assert.equal(backRes.status, 200);
    assert.equal(backRes.json.status.mode, 'mock');

    const health = await apiJson(env.port, 'GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.mode, 'mock');
  });
});
