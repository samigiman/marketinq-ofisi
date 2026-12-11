// Living Office v2 testləri: SSRF qoruması, öyrənmə/kompüter/bacarıqlar, bazar,
// komanda müzakirələri, dalğalı kampaniyalar v2 və isti model dəyişməsi.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { monitorEventLoopDelay } from 'node:perf_hooks';

import { TEAM } from '../public/team.js';
import { escapeHtml, renderMarkdown } from '../public/js/markdown.js';
import { createLearningEngine } from '../src/learning.mjs';
import {
  isPrivateIp,
  isSafePublicUrl,
  resolveSafePublicUrl,
  fetchSafePublicText,
} from '../src/research.mjs';
import { checkSecurity, resolveSafe } from '../src/security.mjs';
import { parseKpiCsv, formatKpiContext } from '../src/tools.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function startMainServer(outDir, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['server.mjs'], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        MOCK: '1',
        PORT: '0',
        OUT_DIR: outDir,
        MEMORY_DIR: path.join(outDir, 'yaddas'),
        PC_DIR: path.join(outDir, 'pc'),
        MOCK_DELAY: '0',
        MEMORY_RUFLO: '0',
        BIRJA_URL: 'off',
        UPDATE_CHECK: '0',
        AUTO_STUDY: '0',
        ...extraEnv,
      },
    });
    let out = '';
    const t = setTimeout(() => {
      p.kill('SIGKILL');
      reject(new Error(`Server başlamadı: ${out}`));
    }, 15000);
    p.stdout.on('data', (d) => {
      out += d;
      const m = out.match(/localhost:(\d+)/);
      if (m) {
        clearTimeout(t);
        resolve({
          p,
          base: `http://127.0.0.1:${m[1]}`,
          stop: (signal = 'SIGKILL') => new Promise((r) => {
            p.once('close', r);
            p.kill(signal);
          }),
        });
      }
    });
    p.stderr.on('data', (d) => { out += d; });
    p.on('error', (e) => {
      clearTimeout(t);
      reject(e);
    });
  });
}

async function apiJson(base, method, urlPath, bodyObj = undefined, extraHeaders = {}) {
  const headers = { ...extraHeaders };
  let body;
  if (bodyObj !== undefined) {
    if (!Object.keys(headers).some(k => k.toLowerCase() === 'content-type')) {
      headers['content-type'] = 'application/json';
    }
    body = typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj);
  }
  const res = await fetch(`${base}${urlPath}`, { method, headers, body });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, headers: res.headers, text, json };
}

async function pollUntil(fn, timeoutMs = 10000, stepMs = 45) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = await fn();
    if (val) return val;
    await new Promise(r => setTimeout(r, stepMs));
  }
  throw new Error(`pollUntil vaxt aşımı (${timeoutMs}ms)`);
}

describe('Unit: src/research.mjs SSRF mühafizəsi', () => {
  it('daxili IPv4/IPv6 diapazonlarını və sintaktik təhlükəli URL-ləri bloklayır', () => {
    for (const ip of [
      '127.0.0.1',
      '10.0.0.1',
      '172.16.5.4',
      '192.168.1.10',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fe80::1',
      'fc00::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
    ]) {
      assert.equal(isPrivateIp(ip), true, `IP bloklanmalı idi: ${ip}`);
    }
    assert.equal(isPrivateIp('93.184.216.34'), false);
    assert.equal(isPrivateIp('2606:2800:220:1:248:1893:25c8:1946'), false);

    assert.equal(isSafePublicUrl('https://example.com/path'), true);
    assert.equal(isSafePublicUrl('http://localhost:5180/api/health'), false);
    assert.equal(isSafePublicUrl('http://127.0.0.1:5180'), false);
    assert.equal(isSafePublicUrl('http://169.254.169.254/latest/meta-data/'), false);
    assert.equal(isSafePublicUrl('http://[::1]:5180/'), false);
    assert.equal(isSafePublicUrl('file:///etc/passwd'), false);
    assert.equal(isSafePublicUrl('https://user:pass@example.com/'), false);
  });

  it('xarici domen DNS ilə daxili IP-yə həll olunanda bloklayır', async () => {
    for (const internalIp of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.168.0.1', '::1', '::ffff:127.0.0.1']) {
      const lookup = async () => [{ address: internalIp, family: internalIp.includes(':') ? 6 : 4 }];
      const res = await resolveSafePublicUrl('https://evil-rebind.example/secret', { lookup });
      assert.equal(res.ok, false, `DNS ${internalIp} bloklanmalı idi`);
    }

    // Qarışıq DNS cavabı (biri ictimai, biri daxili) -> yenə də bloklanmalıdır
    const mixedLookup = async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.5', family: 4 },
    ];
    const mixedRes = await resolveSafePublicUrl('https://dual-dns.example/', { lookup: mixedLookup });
    assert.equal(mixedRes.ok, false);

    // Təmiz ictimai IP -> icazə verilir
    const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];
    const okRes = await resolveSafePublicUrl('https://example.com/article', { lookup: publicLookup });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.address, '93.184.216.34');
  });

  it('xarici domen 302/301 ilə daxili IP-yə və ya daxili DNS-li domenə yönləndirəndə bloklayır', async () => {
    let fetchedInternal = false;
    const lookup = async (hostname) => {
      if (hostname === 'internal-alias.example') return [{ address: '192.168.1.55', family: 4 }];
      return [{ address: '93.184.216.34', family: 4 }];
    };

    // 1) İctimai URL -> 302 -> http://127.0.0.1:5180/api/health
    const text1 = await fetchSafePublicText('https://public.example/redirect-local', {
      lookup,
      fetchImpl: async (u) => {
        if (u.startsWith('http://127.0.0.1')) {
          fetchedInternal = true;
          return new Response('SECRET', { status: 200 });
        }
        return new Response('', { status: 302, headers: { location: 'http://127.0.0.1:5180/api/health' } });
      },
    });
    assert.equal(text1, null);
    assert.equal(fetchedInternal, false);

    // 2) İctimai URL -> 301 -> http://169.254.169.254/latest
    const text2 = await fetchSafePublicText('https://public.example/redirect-meta', {
      lookup,
      fetchImpl: async (u) => {
        if (u.includes('169.254.169.254')) {
          fetchedInternal = true;
          return new Response('META', { status: 200 });
        }
        return new Response('', { status: 301, headers: { location: 'http://169.254.169.254/latest/meta-data/' } });
      },
    });
    assert.equal(text2, null);
    assert.equal(fetchedInternal, false);

    // 3) Çoxaddımlı yönləndirmə: a.example -> b.example -> internal-alias.example (DNS -> 192.168.1.55)
    const text3 = await fetchSafePublicText('https://a.example/step1', {
      lookup,
      fetchImpl: async (u) => {
        if (u.includes('internal-alias.example')) {
          fetchedInternal = true;
          return new Response('INTERNAL', { status: 200 });
        }
        if (u.includes('a.example')) {
          return new Response('', { status: 302, headers: { location: 'https://b.example/step2' } });
        }
        return new Response('', { status: 307, headers: { location: 'https://internal-alias.example/admin' } });
      },
    });
    assert.equal(text3, null);
    assert.equal(fetchedInternal, false);

    // 4) İctimai URL -> 302 -> başqa ictimai URL -> 200 OK
    const text4 = await fetchSafePublicText('https://a.example/clean', {
      lookup,
      fetchImpl: async (u) => {
        if (u.includes('a.example')) {
          return new Response('', { status: 302, headers: { location: 'https://b.example/ok' } });
        }
        return new Response('<html><body><h1>Marketinq Məqaləsi</h1><p>Faydalı məlumat.</p></body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      },
    });
    assert.match(text4, /Marketinq Məqaləsi/);
    assert.doesNotMatch(text4, /<h1>/);
  });
});

describe('Unit: learning.mjs, markdown.js, tools.mjs & security.mjs', () => {
  it('virtual kompüter, skill seçimi, sürətli MLP təlimi və beyin ixrac/idxalını yoxlayır', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'lo-learn-'));
    try {
      const learning = createLearningEngine(ROOT, { dataDir: dir, autoStudy: false });
      await learning.init();
      await learning.ensureAgentComputer({
        id: 'copy',
        name: 'Murad',
        role: 'Kopirayter',
        skills: ['Sloqan', 'Ssenari'],
      });

      await assert.rejects(
        () => learning.writeComputerFile('copy', '../secret.md', 'bad'),
        /icazə|yol/i,
      );

      await learning.writeComputerFile('copy', 'notes/sloqan-qeydi.md', '# Güclü Sloqan\nQısa və yadda qalan olmalıdır.');
      const readRes = await learning.readComputerFile('copy', 'notes/sloqan-qeydi.md');
      assert.match(readRes.content, /Güclü Sloqan/);

      await learning.addSkill('copy', {
        name: 'AIDA Kopirayting',
        description: 'Diqqət, maraq, arzu və hərəkət formulu',
        instructions: 'Mətni 4 mərhələdə qur',
        tags: ['aida', 'kopirayting', 'sloqan'],
      });

      const rel = await learning.selectRelevantSkills('copy', 'AIDA sloqan yaz', 2);
      assert.ok(rel.skills.some(s => s.name === 'AIDA Kopirayting'));

      // Ölçülən: təlim server axınını dondurmur (ən uzun bloklanma), disk yazısı daxil ümumi vaxt yox.
      // Ümumi vaxt paralel testli CI maşınında fayl yazısına görə 100 ms-i keçə bilir.
      const loopDelay = monitorEventLoopDelay({ resolution: 5 });
      loopDelay.enable();
      const t0 = performance.now();
      const step = await learning.trainStep('copy', {
        text: 'Müştəri yönümlü qısa AIDA reklam sloqanı hazırlandı',
        topic: 'AIDA sloqan',
        skillNames: ['AIDA Kopirayting'],
        reward: 1,
        kind: 'task',
      });
      const elapsed = performance.now() - t0;
      loopDelay.disable();
      const blockedMs = loopDelay.max / 1e6;
      assert.ok(blockedMs < 100, `trainStep server axınını ${blockedMs}ms bloklayıb`);
      assert.ok(elapsed < 2000, `trainStep çox ləng oldu: ${elapsed}ms`);
      assert.ok(step.epochs >= 1);
      assert.ok(step.xp >= 15);

      const brain = await learning.exportAgentBrain('copy');
      await learning.importAgentBrain('brand', brain);
      const brandDash = await learning.getAgentDashboard('brand');
      assert.equal(brandDash.epochs, step.epochs);
      assert.ok((await learning.listComputerFiles('brand')).some(f => f.path === 'notes/sloqan-qeydi.md'));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('markdown XSS, tools CSV və security yoxlamalarını keçir', () => {
    const html = renderMarkdown('<script>alert(1)</script>\n\n[Xəta](javascript:alert(1)) & [OK](https://example.com)\n\n| A | B |\n|---|---|\n| 1 | 2 |');
    assert.ok(!html.includes('<script>'));
    assert.ok(!html.includes('javascript:'));
    assert.match(html, /https:\/\/example\.com/);
    assert.match(html, /<table>/);
    assert.equal(escapeHtml('<b>'), '&lt;b&gt;');

    const kpi = parseKpiCsv('tarix;ehate;klik;xerc;gelir;lead\n2026-11-01;10000;300;100;450;15');
    assert.equal(kpi.source, 'csv');
    assert.equal(kpi.reach, 10000);
    assert.equal(kpi.leads, 15);
    assert.match(formatKpiContext(kpi), /REAL KPI/i);

    assert.equal(checkSecurity({ method: 'POST', headers: { host: '127.0.0.1:5180', origin: 'https://evil.test' } }, 5180).ok, false);
    assert.equal(checkSecurity({ method: 'POST', headers: { host: '127.0.0.1:5180', 'sec-fetch-site': 'cross-site' } }, 5180).ok, false);
    assert.equal(resolveSafe(ROOT, '../etc/passwd'), null);
  });
});

describe('Server Integration: origin/main üzərində Living Office v2', () => {
  let outDir;
  let srv;

  before(async () => {
    outDir = await mkdtemp(path.join(tmpdir(), 'ofis-lo-v2-'));
    srv = await startMainServer(outDir);
    // AI Lab heyəti main heyətinə bağlıdır: testdə istifadə olunan SEO mütəxəssisi main qaydası ilə işə götürülür.
    const hired = await apiJson(srv.base, 'POST', '/api/staff/hire', { id: 'seo' });
    assert.equal(hired.status, 200);
  });

  after(async () => {
    if (srv) await srv.stop('SIGKILL');
    if (outDir) await rm(outDir, { recursive: true, force: true });
  });

  it('bütün 21 main agentini kampaniya şablonlarında əhatə edir və /api/v2/campaign checkpoint/approve/revise/cancel işlədir', async () => {
    const tplRes = await apiJson(srv.base, 'GET', '/api/campaign/templates');
    assert.equal(tplRes.status, 200);
    assert.equal(tplRes.json.templates.length, 5);

    const fullTpl = tplRes.json.templates.find(t => t.id === 'full-launch');
    const coveredIds = new Set(fullTpl.waves.flatMap(w => w.steps.map(s => s.id)));
    assert.equal(coveredIds.size, TEAM.length);
    for (const member of TEAM) {
      assert.ok(coveredIds.has(member.id), `full-launch ${member.id} agentini əhatə etməlidir`);
    }

    const startRes = await apiJson(srv.base, 'POST', '/api/v2/campaign', {
      templateId: 'seo-growth',
      pauseAtCheckpoints: true,
      brief: { name: 'Main Integration SEO', goal: 'Orqanik trafik +40%' },
    });
    assert.equal(startRes.status, 200);
    const campId = startRes.json.campaignId;

    const paused = await pollUntil(async () => {
      const list = await apiJson(srv.base, 'GET', '/api/v2/campaigns');
      const c = list.json.campaigns.find(x => x.id === campId);
      return c?.status === 'waiting_approval' ? c : null;
    });
    assert.equal(paused.status, 'waiting_approval');

    const appRes = await apiJson(srv.base, 'POST', `/api/v2/campaign/${campId}/approve`, {
      feedback: 'Texniki SEO vurğusunu artırın',
    });
    assert.equal(appRes.status, 200);

    const doneCamp = await pollUntil(async () => {
      const list = await apiJson(srv.base, 'GET', '/api/v2/campaigns');
      const c = list.json.campaigns.find(x => x.id === campId);
      return c?.status === 'done' ? c : null;
    });
    assert.ok(doneCamp.finalFile);
    const md = await readFile(path.join(outDir, doneCamp.finalFile), 'utf8');
    assert.match(md, /Main Integration SEO/);

    const revRes = await apiJson(srv.base, 'POST', `/api/v2/campaign/${campId}/revise`, {
      agentId: 'seo',
      feedback: 'Mobil sürət bölməsi əlavə et',
    });
    assert.equal(revRes.status, 200);
    assert.match(revRes.json.step.output, /Mobil sürət/);

    const cancelStart = await apiJson(srv.base, 'POST', '/api/v2/campaign', {
      templateId: 'seo-growth',
      pauseAtCheckpoints: true,
      brief: { name: 'Ləğv Testi' },
    });
    assert.equal(cancelStart.status, 200);
    const cancelRes = await apiJson(srv.base, 'POST', `/api/v2/campaign/${cancelStart.json.campaignId}/cancel`, {});
    assert.equal(cancelRes.status, 200);
  });

  it('kompüter, bacarıqlar, araşdırma, bazar (işə götür/ixrac/çıxar), müzakirə, məsləhət və model dəyişməsini işlədir', async () => {
    // 1. Kompüter və bacarıqlar
    const writeFileRes = await apiJson(srv.base, 'POST', '/api/agent/computer/file', {
      agentId: 'copy',
      path: 'notes/brend-sesi.md',
      content: '# Brend Səsi\nSəmimi, qısa və fakt əsaslı yazırıq.',
    });
    assert.equal(writeFileRes.status, 200);

    const addSkillRes = await apiJson(srv.base, 'POST', '/api/agent/skills', {
      agentId: 'copy',
      name: 'PAS Formulası',
      description: 'Problem-Agitation-Solution',
      instructions: 'Müştəri ağrısını 1 cümlə ilə aç',
      tags: ['pas', 'kopirayting'],
    });
    assert.equal(addSkillRes.status, 200);

    const dashRes = await apiJson(srv.base, 'GET', '/api/learning/dashboard');
    assert.equal(dashRes.status, 200);
    assert.ok(dashRes.json.totalEpochs >= 2);

    // 2. Araşdırma (outputs/arasdirmalar + computer/research)
    const resStart = await apiJson(srv.base, 'POST', '/api/research', {
      agentId: 'seo',
      topic: 'Azərbaycanda e-ticarət SEO trendləri',
      urls: ['http://127.0.0.1:5180/blocked'],
    });
    assert.equal(resStart.status, 200);
    await pollUntil(async () => {
      const comp = await apiJson(srv.base, 'GET', '/api/agent/computer?id=seo');
      return comp.json.files.some(f => f.path.startsWith('research/')) ? comp : null;
    });

    // 3. Bazar: işə götür, ixrac/idxal, işdən çıxar
    const mkt = await apiJson(srv.base, 'GET', '/api/marketplace');
    assert.equal(mkt.status, 200);
    assert.ok(mkt.json.listings.length >= 6);

    const hire = await apiJson(srv.base, 'POST', '/api/marketplace/hire', { listingId: 'tiktok-prod' });
    assert.equal(hire.status, 200);
    assert.ok(hire.json.dashboard.xp >= 360);

    const bundleRes = await apiJson(srv.base, 'GET', '/api/marketplace/export?id=copy');
    assert.equal(bundleRes.status, 200);
    assert.equal(bundleRes.json.format, 'marketinq-hq-agent-v1');

    const fire = await apiJson(srv.base, 'POST', '/api/roster/tiktok-prod/fire', { reason: 'Test tamamlandı' });
    assert.equal(fire.status, 200);
    const rosterAfterFire = await apiJson(srv.base, 'GET', '/api/roster');
    assert.ok(rosterAfterFire.json.alumni.some(a => a.id === 'tiktok-prod'));

    // 4. Müzakirə və 1-ə-1 məsləhət
    const discStart = await apiJson(srv.base, 'POST', '/api/discussion', {
      topic: 'Novruz kampaniyasında TikTok vs Google Ads büdcə bölgüsü',
      rounds: 1,
      includeResearch: false,
      participantIds: ['cmo', 'marketer', 'copy'],
    });
    assert.equal(discStart.status, 200);
    const discDone = await pollUntil(async () => {
      const d = await apiJson(srv.base, 'GET', '/api/discussions');
      const found = d.json.discussions.find(x => x.id === discStart.json.discussionId);
      return found?.status === 'done' ? found : null;
    });
    assert.ok(discDone.proposalFile);
    const outList = await apiJson(srv.base, 'GET', '/api/outputs');
    assert.ok(outList.json.some(o => o.f === discDone.proposalFile));

    const consultRes = await apiJson(srv.base, 'POST', '/api/consult', {
      fromAgentId: 'copy',
      toAgentId: 'seo',
      question: 'Landing səhifə üçün əsas H1 açar sözü nə olsun?',
    });
    assert.equal(consultRes.status, 200);
    assert.ok(consultRes.json.answer.length > 0);

    // 5. İsti Model/API dəyişməsi və gizli açar maskalaması
    const setRes = await apiJson(srv.base, 'POST', '/api/settings', {
      provider: 'openai',
      model: 'gpt-4o',
      chatModel: 'gpt-4o-mini',
      apiKeys: { openai: 'sk-super-secret-xyz-9999' },
      agentModels: { copy: 'gemini:gemini-2.5-flash' },
    });
    assert.equal(setRes.status, 200);
    assert.equal(setRes.json.settings.hasOpenaiKey, true);
    assert.ok(!JSON.stringify(setRes.json).includes('sk-super-secret-xyz-9999'));

    const getSetRes = await apiJson(srv.base, 'GET', '/api/settings');
    assert.equal(getSetRes.status, 200);
    assert.ok(!JSON.stringify(getSetRes.json).includes('sk-super-secret-xyz-9999'));

    // Mock rejiminə geri qayıt
    await apiJson(srv.base, 'POST', '/api/settings', { provider: 'mock', clearKeys: ['openai'] });
  });
});
