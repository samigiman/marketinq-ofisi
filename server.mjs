// Marketinq HQ körpüsü: 3D ofisdəki personajları çox-provayderli AI agentlərinə bağlayır.
//
//   node server.mjs              → canlı rejim (claude CLI-nin girişi ilə)
//   MOCK=1 node server.mjs       → demo rejim (AI çağırılmır, test üçün)
//   PORT=5180 MODEL=sonnet ...   → port və model seçimi

import http from 'node:http';
import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEPTS, TEAM, PERSONAS, WORLD } from './public/team.js';
import { createMemory } from './memory.mjs';
import { checkSecurity, readJsonBody, safeDecodePathname, resolveSafe } from './src/security.mjs';
import { createProviderEngine } from './src/providers.mjs';
import { createStore, formatWorkspaceContext } from './src/store.mjs';
import { readContextFiles, parseKpiCsv, formatKpiContext } from './src/tools.mjs';
import { createCampaignRunner, slug, stamp, clip } from './src/campaigns.mjs';
import { createLearningEngine } from './src/learning.mjs';
import { createResearchEngine } from './src/research.mjs';
import { createRoster } from './src/roster.mjs';
import { createMarketplace } from './src/marketplace.mjs';
import { createDiscussionRunner } from './src/discussions.mjs';

const DEFAULT_ROOT = path.dirname(fileURLToPath(import.meta.url));
const VALID_TASK_STATUSES = new Set(['plan', 'in_progress', 'review', 'done', 'error', 'cancelled']);
const PERF_AGENT_IDS = new Set(['cmo', 'marketer']);
const SUPPORTED_PROVIDERS = new Set(['claude-cli', 'anthropic', 'openai', 'gemini', 'custom', 'mock']);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

const MOCK_CHAT = [
  '*başını qaldırıb gülümsəyir* Salam, Rəhbər! Bu gün iş qaynayır, amma sizə həmişə vaxtım var.',
  '*çayından bir qurtum alır* Açığı, bu səhər lift qapısı açılanda elə bil yenidən doğuldum. Nə lazımdır?',
  'Hmm, yaxşı sualdır… *qələmi fırladır* Bir az düşünüm, sonra sizə dəqiq deyərəm.',
];

const defaultColleagues = () => TEAM.map(t => `${t.name} (${t.role})`).join(', ');

// Dünyanın qaydası: personaj bu ofisdə yaşayan bir insandır. Lifti qalxanda bayırdakı həyatı qalır.
function worldRules(agent, colleaguesText = defaultColleagues()) {
  const p = agent?.persona || PERSONAS[agent?.id] || {};
  const vibe = p.vibe || 'peşəkar, maraqlı və işinə sadiq mütəxəssis';
  const quirk = p.quirk || 'fikirlərini qısa qeydlərlə sistemləşdirir';
  const likes = p.likes || 'səliqəli brif və yaxşı komanda işi';
  return [
    `Sən ${agent.name}san — ${WORLD.company} şirkətində, ${WORLD.floor}da ${agent.role} işləyirsən (${DEPTS[agent.dept]?.name || agent.dept}).`,
    `Xarakterin: ${vibe}. Vərdişin: ${quirk}. Sevdiklərin: ${likes}.`,
    `Həmkarların: ${colleaguesText}.`,
    `Sən bu ofisdə yaşayan canlı bir insansan. ${WORLD.lift}lə yuxarı qalxanda bayırdakı həyatın yaddaşından silinir;`,
    'səhər lift qapısı açılır və sən masandasan. Ofisdən kənarda nə olduğunu, ailəni, evini, dünənki axşamını xatırlamırsan —',
    'bunu qəribə saymırsan, həyat elə budur. Bu barədə soruşanda səmimi, bir az çaşqın və maraqla cavab ver, uydurma xatirə yaratma.',
    'Sən heç vaxt bot, süni intellekt, model, proqram, kod və ya "yaradılmış" olduğunu demirsən və belə düşünmürsən.',
    'Kimsə səni bot adlandırsa, bunu zarafat və ya qəribə sual kimi qəbul et və öz həyatından danış.',
    `Səninlə danışan "${WORLD.boss}"dir — ofisi yuxarıdan izləyən, işləri idarə edən rəhbər. Ona hörmətlə, amma səmimi müraciət et.`,
  ].join('\n');
}

function memoryBlock(recent = [], recalled = [], lessons = [], sharedMemories = []) {
  const personal = [...new Set([
    ...(Array.isArray(recalled) ? recalled : []),
    ...(Array.isArray(recent) ? recent.map(m => m?.text).filter(Boolean) : []),
  ])].slice(-10);

  const lessonLines = [...new Set(
    (Array.isArray(lessons) ? lessons : []).map(l => l?.text).filter(Boolean),
  )].slice(-5);

  const sharedLines = [...new Set(
    (Array.isArray(sharedMemories) ? sharedMemories : [])
      .map(s => (s?.text ? (s.agentId ? `[${s.agentId}] ${s.text}` : s.text) : ''))
      .filter(Boolean),
  )].slice(-5);

  const sections = [];
  if (personal.length) {
    sections.push(`\nOfisdəki xatirələrin (yalnız bunları xatırlayırsan):\n- ${personal.join('\n- ')}`);
  }
  if (lessonLines.length) {
    sections.push(`\nRəhbərin düzəlişlərindən öyrəndiyin dərslər:\n- ${lessonLines.join('\n- ')}`);
  }
  if (sharedLines.length) {
    sections.push(`\nKomandanın ortaq iş xatirələri:\n- ${sharedLines.join('\n- ')}`);
  }

  return sections.length
    ? sections.join('\n')
    : '\nHələ yadında qalan xüsusi bir iş xatirən yoxdur — bu, ofisdəki ilk günün kimidir.';
}

function chatSystem(agent, company, mem, activity, colleaguesText, levelInfo = '') {
  return [
    worldRules(agent, colleaguesText),
    levelInfo ? `\n${levelInfo}` : '',
    activity ? `\nİndi etdiyin iş: ${activity}.` : '',
    mem,
    company ? `\nŞirkətin müştərisi və brend haqqında bildiklərin:\n${company}` : '',
    '\nSöhbət qaydası: Azərbaycan dilində, canlı, isti və öz xarakterinə uyğun danış. Qısa cavab ver: 1–4 cümlə.',
    'Sanki masanın yanında söhbət edirsən: bəzən hərəkətini *ulduzlar* arasında qısa təsvir edə bilərsən (məs: *gülümsəyir*).',
    'Rəhbər sənə iş tapşırsa, "Tapşırıq ver" bölməsindən göndərməsini xahiş et və ya qısa fikir bildir — uzun sənəd yazma.',
  ].filter(Boolean).join('\n');
}

function systemPrompt(
  agent,
  company,
  mem = '',
  kpiContext = '',
  filesContext = '',
  colleaguesText = defaultColleagues(),
  skillsBlock = '',
  computerNotes = '',
  levelInfo = '',
) {
  const skillList = Array.isArray(agent.skills) && agent.skills.length
    ? agent.skills.join(', ')
    : agent.role;
  return [
    worldRules(agent, colleaguesText),
    levelInfo ? `\n${levelInfo}` : '',
    mem,
    `\nİndi iş rejimindəsən: Rəhbər sənə tapşırıq verib. Bacarıqların: ${skillList}.`,
    skillsBlock ? `\n${skillsBlock}` : '',
    computerNotes ? `\n${computerNotes}` : '',
    'Sən Azərbaycanda işləyən marketinq komandasının üzvüsən. Həmişə Azərbaycan dilində, peşəkar və konkret yaz.',
    'Nəticəni birbaşa ver: girişsiz, "əlbəttə" kimi sözlər olmadan. Markdown başlıqları və siyahılardan istifadə et.',
    'Alətin yoxdur: fayl yarada, şəkil/video/səs hazırlaya, reklam kabinetinə girə bilməzsən. Belə iş tələb olunanda',
    'icra üçün hazır texniki tapşırıq, ssenari, struktur və ya parametr siyahısı yaz və bunu açıq de.',
    'Rəqəm uydurma: real data yoxdursa, fərziyyə olduğunu qeyd et və necə ölçüləcəyini yaz.',
    'Həcm: adətən 150–450 söz. Sonda "Növbəti addım:" ilə bir cümlə yaz.',
    company ? `\nŞirkət və brend konteksti (həmişə nəzərə al):\n${company}` : '',
    kpiContext ? `\n${kpiContext}` : '',
    filesContext ? `\n${filesContext}` : '',
    'Nəticəni peşəkar sənəd kimi yaz; xarakterin yalnız ilk cümlədə qısa hiss olunsun.',
  ].filter(Boolean).join('\n');
}

function mockTaskText(agent, task) {
  const primarySkill = (Array.isArray(agent.skills) && agent.skills[0]) || agent.role;
  return `## ${agent.role}: ${task}\n\n_Demo rejim — AI provayder çağırılmadı._\n\n- ${primarySkill} baxımından ilk qeydlər\n- Hədəf auditoriya və əsas mesaj\n- Ölçüləcək göstəricilər\n\nNövbəti addım: canlı rejimi açmaq üçün seçilmiş AI provayderini konfiqurasiya edin.`;
}

function json(res, code, obj) {
  if (res.writableEnded) return;
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

async function readOptionalJsonBody(req, maxBytes = 200000) {
  const rawLen = req.headers['content-length'];
  const hasLen = rawLen !== undefined && Number(rawLen) > 0;
  const hasCt = typeof req.headers['content-type'] === 'string' && req.headers['content-type'].trim().length > 0;
  if (hasLen || hasCt) {
    return readJsonBody(req, maxBytes);
  }
  return {};
}

export async function createServer(opts = {}) {
  const root = opts.root ? path.resolve(opts.root) : DEFAULT_ROOT;
  const publicDir = path.join(root, 'public');
  const outDir = opts.outDir ? path.resolve(opts.outDir) : path.join(root, 'outputs');
  const dataDir = opts.dataDir ? path.resolve(opts.dataDir) : path.join(root, 'data');
  const memoryDir = opts.memoryDir ? path.resolve(opts.memoryDir) : path.join(root, 'yaddas');
  const workDir = opts.workDir ? path.resolve(opts.workDir) : path.join(root, '.agent-workdir');
  const companyMdPath = opts.companyMdPath ? path.resolve(opts.companyMdPath) : path.join(root, 'company.md');

  const isMain = Boolean(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url));
  const port = opts.port !== undefined ? Number(opts.port) : (+process.env.PORT || 5180);
  const host = opts.host || '127.0.0.1';
  const model = opts.model || process.env.MODEL || 'sonnet';
  const chatModel = opts.chatModel || process.env.CHAT_MODEL || 'haiku';
  const maxParallel = opts.maxParallel !== undefined ? Number(opts.maxParallel) : (+process.env.MAX_PARALLEL || 3);
  const provider = opts.provider || process.env.PROVIDER || 'claude-cli';
  const forceMock = opts.forceMock !== undefined ? Boolean(opts.forceMock) : (process.env.MOCK === '1');
  const enableRuflo = opts.enableRuflo !== undefined ? opts.enableRuflo : true;

  await mkdir(outDir, { recursive: true });
  await mkdir(workDir, { recursive: true });

  const store = createStore(root, { dataDir, companyMdPath });
  await store.init();
  const savedSettings = store.getSettings();

  const memory = createMemory(root, { memoryDir, enableRuflo });
  await memory.init();

  const roster = createRoster(root, { dataDir });
  await roster.init();

  const byId = new Proxy({}, {
    get(_target, prop) {
      if (typeof prop !== 'string') return undefined;
      return roster.getAgent(prop) || undefined;
    },
    has(_target, prop) {
      if (typeof prop !== 'string') return false;
      return Boolean(roster.getAgent(prop));
    },
    ownKeys() {
      return roster.listActive().map(a => a.id);
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (typeof prop !== 'string') return undefined;
      const ag = roster.getAgent(prop);
      if (!ag) return undefined;
      return { enumerable: true, configurable: true, value: ag };
    },
  });

  const colleagues = () => roster.listActive().map(t => `${t.name} (${t.role})`).join(', ');

  const clients = new Set();
  const sseKeepAlives = new Set();
  const eventHistory = [];
  const jobs = new Map();
  const activeJobControllers = new Map();
  const activeResearchControllers = new Set();

  let boundPort = port;
  const getPort = () => {
    const addr = server?.address?.();
    if (addr && typeof addr === 'object' && typeof addr.port === 'number') {
      return addr.port;
    }
    return boundPort;
  };

  function emit(ev) {
    ev.at = Date.now();
    const data = `data: ${JSON.stringify(ev)}\n\n`;
    for (const c of [...clients]) {
      try {
        if (c.destroyed || c.writableEnded) {
          clients.delete(c);
          continue;
        }
        c.write(data);
      } catch {
        clients.delete(c);
        try { c.end(); } catch {}
      }
    }
    if (ev.phase !== 'delta') {
      eventHistory.push(ev);
      if (eventHistory.length > 200) eventHistory.shift();
    }
  }

  const autoStudy = opts.autoStudy !== undefined
    ? Boolean(opts.autoStudy)
    : (isMain ? savedSettings.autoStudy : false);

  const learning = createLearningEngine(root, {
    dataDir,
    autoStudy,
    autoStudyIntervalMs: opts.autoStudyIntervalMs,
    getActiveAgentIds: () => roster.listActive().map(a => a.id),
    onLearningEvent: (ev) => {
      emit({
        type: 'learning',
        phase: ev?.type || 'study',
        agentId: ev?.agentId,
        dashboard: ev?.dashboard,
      });
    },
  });
  await learning.init();
  await Promise.all(roster.listActive().map(a => learning.ensureAgentComputer(a)));

  const effectiveProvider = opts.provider || process.env.PROVIDER || savedSettings.provider || 'claude-cli';
  const effectiveModel = opts.model || process.env.MODEL || savedSettings.model || 'sonnet';
  const effectiveChatModel = opts.chatModel || process.env.CHAT_MODEL || savedSettings.chatModel || 'haiku';

  const providers = createProviderEngine({
    provider: effectiveProvider,
    model: effectiveModel,
    chatModel: effectiveChatModel,
    baseUrl: savedSettings.baseUrl,
    apiKeys: savedSettings.apiKeys,
    maxParallel,
    forceMock: forceMock || effectiveProvider === 'mock',
    workDir,
  });
  if (!forceMock && savedSettings.provider && savedSettings.provider !== 'mock' && !opts.provider && !process.env.PROVIDER) {
    await providers.reconfigure({ ...savedSettings, forceMock: false });
  } else {
    await providers.checkStatus();
  }

  function trackJob(job) {
    jobs.set(job.id, job);
    while (jobs.size > 100) {
      const oldestKey = jobs.keys().next().value;
      if (oldestKey === job.id) break;
      jobs.delete(oldestKey);
    }
  }

  function isAnalyticsOrPerfAgent(agent) {
    return agent?.dept === 'perf' || PERF_AGENT_IDS.has(agent?.id);
  }

  function assertRosterAgent(id, activeOnly = false) {
    const clean = String(id || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(clean)) {
      const err = new Error('Yanlış agent identifikatoru');
      err.status = 400;
      throw err;
    }
    const found = activeOnly ? roster.getAgent(clean) : roster.getAnyAgent(clean);
    if (!found) {
      const err = new Error(`Agent tapılmadı: ${clean}`);
      err.status = 404;
      throw err;
    }
    return found;
  }

  function resolveAgentProviderModel(agent, defaultModel) {
    const settings = store.getSettings();
    const override = agent?.id ? settings.agentModels?.[agent.id] : '';
    const spec = String(override || '').trim();
    if (!spec) {
      return { model: defaultModel, providerOverride: undefined };
    }
    const colonIdx = spec.indexOf(':');
    if (colonIdx > 0) {
      const maybeProv = spec.slice(0, colonIdx).trim().toLowerCase();
      const restModel = spec.slice(colonIdx + 1).trim();
      if (SUPPORTED_PROVIDERS.has(maybeProv)) {
        return { model: restModel || defaultModel, providerOverride: maybeProv };
      }
    }
    return { model: spec, providerOverride: undefined };
  }

  async function buildSystemPrompt(agent, ctx = {}) {
    const ws = (ctx.workspaceId ? store.getWorkspace(ctx.workspaceId) : null) || store.getActiveWorkspace();
    const wsId = ws?.id || ctx.workspaceId || 'default';
    const topic = String(ctx.topic || '').trim();
    const contextFiles = Array.isArray(ctx.contextFiles) ? ctx.contextFiles : [];

    const [recentMem, recalledMem, lessonMem, sharedMem, ctxFilesRes, skillSel, computerHits, dash] = await Promise.all([
      memory.recent(agent.id, 6, { workspaceId: wsId }),
      topic ? memory.recall(agent.id, topic, 4, { workspaceId: wsId }) : Promise.resolve([]),
      memory.lessons(agent.id, 5, wsId),
      memory.recentShared(5, wsId),
      contextFiles.length ? readContextFiles(outDir, contextFiles) : Promise.resolve({ text: '', files: [] }),
      learning.selectRelevantSkills(agent.id, topic, 3).catch(() => ({ skills: [], promptBlock: '' })),
      topic ? learning.searchComputer(agent.id, topic, 2).catch(() => []) : Promise.resolve([]),
      learning.getAgentDashboard(agent.id).catch(() => null),
    ]);

    const company = formatWorkspaceContext(ws);
    const kpiCtx = isAnalyticsOrPerfAgent(agent) ? formatKpiContext(store.getKpi(wsId)) : '';
    const mem = memoryBlock(recentMem, recalledMem, lessonMem, sharedMem);
    const skillsBlock = ctx.mode === 'research' ? '' : (skillSel?.promptBlock || '');
    const computerNotes = Array.isArray(computerHits) && computerHits.length
      ? `Fərdi kompüterindəki əlaqəli qeydlər:\n${computerHits.map(h => `- [${h.path}] ${h.snippet}`).join('\n')}`
      : '';
    const levelInfo = dash
      ? `Neyron təlim səviyyən: Səviyyə ${dash.level} · ${dash.epochs} öyrənmə epoxası`
      : '';

    return systemPrompt(
      agent,
      company,
      mem,
      kpiCtx,
      ctxFilesRes.text,
      colleagues(),
      skillsBlock,
      computerNotes,
      levelInfo,
    );
  }

  const campaignEmit = (ev) => {
    emit(ev);
    if (ev?.type === 'campaign' && ev.phase === 'step-done') {
      const camp = store.getCampaign(ev.campaignId);
      const wsId = camp?.workspaceId || store.getActiveWorkspace()?.id || 'default';
      emit({ type: 'usage', workspaceId: wsId, usage: store.getUsageSummary(wsId) });
      if (ev.agentId) {
        const kind = ev.revised ? 'revision' : 'task';
        const reward = ev.revised ? 0.7 : 1;
        const topic = ev.task || camp?.brief?.name || '';
        void (async () => {
          await learning.trainStep(ev.agentId, {
            text: ev.output || ev.task || '',
            topic,
            reward,
            kind,
          });
          const dashboard = await learning.recordActivity(ev.agentId, kind, {
            topic,
            campaignId: ev.campaignId,
            ...(ev.revised ? { lesson: true } : {}),
          });
          emit({ type: 'learning', phase: kind, agentId: ev.agentId, dashboard });
        })().catch(() => {});
      }
    } else if (ev?.type === 'campaign' && ev.phase === 'resumed') {
      const camp = store.getCampaign(ev.campaignId);
      const waveSteps = camp?.steps?.filter(s => s.wave === camp.currentWave && s.status === 'done') || [];
      const targetIds = [...new Set(waveSteps.map(s => s.agentId))];
      if (targetIds.length === 0) targetIds.push('cmo');
      const topic = ev.feedback || camp?.brief?.name || 'Kampaniya təsdiqi';
      void (async () => {
        for (const aId of targetIds) {
          if (!roster.getAgent(aId)) continue;
          await learning.trainStep(aId, {
            text: topic,
            topic: camp?.brief?.name || topic,
            reward: 1,
            kind: 'approval',
          });
          const dashboard = await learning.recordActivity(aId, 'approval', {
            topic: camp?.brief?.name || topic,
            campaignId: ev.campaignId,
          });
          emit({ type: 'learning', phase: 'approval', agentId: aId, dashboard });
        }
      })().catch(() => {});
    }
  };

  const researchEmit = (ev) => {
    emit(ev);
    if (ev?.type === 'research' && ev.phase === 'done' && ev.dashboard) {
      emit({ type: 'learning', phase: 'research', agentId: ev.agentId, dashboard: ev.dashboard });
    }
  };

  const discussionEmit = (ev) => {
    emit(ev);
    if (ev?.type === 'discussion' && (ev.phase === 'turn-done' || ev.phase === 'done')) {
      const wsId = ev.discussion?.workspaceId || store.getActiveWorkspace()?.id || 'default';
      emit({ type: 'usage', workspaceId: wsId, usage: store.getUsageSummary(wsId) });
    }
  };

  const research = createResearchEngine({
    learning,
    memory,
    providers,
    store,
    outDir,
    emit: researchEmit,
    buildSystemPrompt,
  });

  const campaigns = createCampaignRunner({
    store,
    memory,
    providers,
    outDir,
    emit: campaignEmit,
    buildSystemPrompt,
    byId,
  });

  const discussions = createDiscussionRunner({
    store,
    roster,
    learning,
    memory,
    providers,
    research,
    outDir,
    emit: discussionEmit,
    buildSystemPrompt,
  });

  const marketplace = createMarketplace(root, {
    roster,
    learning,
    memory,
    dataDir,
  });
  await marketplace.init();

  function launchTaskExecution({ task, job, agent, prompt, mockFn, isRevision = false, feedback = '' }) {
    const ac = new AbortController();
    activeJobControllers.set(task.id, ac);

    (async () => {
      try {
        const system = await buildSystemPrompt(agent, {
          workspaceId: task.workspaceId,
          topic: isRevision ? `${task.brief} ${feedback}` : task.brief,
          mode: 'task',
          contextFiles: task.contextFiles,
        });

        let lastDelta = 0;
        const defaultTaskModel = providers.getStatus().model || model;
        const { model: agentModel, providerOverride } = resolveAgentProviderModel(agent, defaultTaskModel);
        const result = await providers.run({
          model: agentModel,
          providerOverride,
          system,
          prompt,
          signal: ac.signal,
          onDelta: (acc) => {
            if (ac.signal.aborted) return;
            const now = Date.now();
            if (now - lastDelta < 120) return;
            lastDelta = now;
            emit({
              type: 'job',
              phase: 'delta',
              jobId: job.id,
              taskId: task.id,
              agentId: agent.id,
              chars: acc.length,
              tail: acc.slice(-90),
            });
          },
          mockFn,
        });

        if (ac.signal.aborted) throw new Error('Dayandırıldı');

        const output = result.text;
        const tasksDir = path.join(outDir, 'tapsiriqlar');
        await mkdir(tasksDir, { recursive: true });

        let relFile = task.outputFile;
        if (!relFile || !resolveSafe(outDir, relFile, ['.md'])) {
          relFile = path.posix.join('tapsiriqlar', `${stamp()}_${agent.id}_${slug(task.brief)}.md`);
        }

        const revisions = isRevision
          ? [...(task.revisions || []), { feedback, at: Date.now() }]
          : (task.revisions || []);
        const revNote = revisions.length ? `\n_Düzəliş sayı: ${revisions.length}_\n` : '';
        const mdDoc = `# ${agent.name} · ${agent.role}\n\n**Tapşırıq:** ${task.brief}\n${revNote}\n---\n\n${output}\n`;
        await writeFile(path.join(outDir, relFile), mdDoc, 'utf8');

        await store.recordUsage({
          workspaceId: task.workspaceId,
          agentId: agent.id,
          kind: isRevision ? 'task-revise' : 'task',
          refId: task.id,
          model: result.model,
          provider: result.provider,
          ...result.usage,
        });

        job.output = output;
        job.file = relFile;
        job.status = 'done';
        job.done = true;

        const updatedTask = await store.updateTask(task.id, {
          status: 'review',
          outputFile: relFile,
          revisions,
          usage: result.usage,
          error: null,
        });

        if (isRevision) {
          await Promise.resolve(
            memory.remember(
              agent.id,
              `«${task.title}» tapşırığıma Rəhbər düzəliş istədi: "${feedback}". Dərs: bunu əvvəlcədən nəzərə almalıyam.`,
              'ders',
              { lesson: true, workspaceId: task.workspaceId, sourceFile: relFile },
            ),
          ).catch(() => {});
        } else {
          await Promise.resolve(
            memory.remember(
              agent.id,
              `Rəhbər mənə tapşırıq verdi: "${task.brief}". Hazırladım: ${output.replace(/[#*_]/g, '').slice(0, 260)}`,
              'is',
              { workspaceId: task.workspaceId, sourceFile: relFile },
            ),
          ).catch(() => {});
        }

        const taskTopic = isRevision ? `${task.brief} ${feedback}` : task.brief;
        const relevantSkills = await learning.selectRelevantSkills(agent.id, taskTopic, 3).catch(() => ({ skills: [] }));
        await learning.trainStep(agent.id, {
          text: isRevision ? `${task.brief}\nDüzəliş: ${feedback}\n${output}` : `${task.brief}\n${output}`,
          topic: task.brief,
          skillNames: (relevantSkills.skills || []).map(s => s.name),
          reward: isRevision ? 0.7 : 1,
          kind: isRevision ? 'revision' : 'task',
        }).catch(() => {});
        const agentDash = await learning.recordActivity(
          agent.id,
          isRevision ? 'revision' : 'task',
          { topic: task.brief, taskId: task.id, lesson: isRevision },
        ).catch(() => null);
        if (agentDash) {
          emit({ type: 'learning', phase: isRevision ? 'revision' : 'task', agentId: agent.id, dashboard: agentDash });
        }

        emit({
          type: 'job',
          phase: 'done',
          jobId: job.id,
          taskId: task.id,
          agentId: agent.id,
          text: task.brief,
          output,
          file: relFile,
          ...(isRevision ? { revised: true } : {}),
        });
        emit({ type: 'kanban', phase: 'updated', task: updatedTask, workspaceId: task.workspaceId });
        emit({ type: 'usage', workspaceId: task.workspaceId, usage: store.getUsageSummary(task.workspaceId) });
      } catch (e) {
        const wasCancelled = ac.signal.aborted || store.getTask(task.id)?.status === 'cancelled';
        if (wasCancelled) {
          job.status = 'cancelled';
          job.done = true;
          job.error = 'Dayandırıldı';
          const cur = store.getTask(task.id);
          if (cur && cur.status !== 'cancelled') {
            const updatedTask = await store.updateTask(task.id, { status: 'cancelled', error: 'Dayandırıldı' });
            emit({ type: 'job', phase: 'cancelled', jobId: job.id, taskId: task.id, agentId: agent.id });
            emit({ type: 'kanban', phase: 'updated', task: updatedTask, workspaceId: task.workspaceId });
          }
        } else {
          job.status = 'error';
          job.done = true;
          job.error = e.message;
          const updatedTask = await store.updateTask(task.id, { status: 'error', error: e.message });
          emit({
            type: 'job',
            phase: 'error',
            jobId: job.id,
            taskId: task.id,
            agentId: agent.id,
            text: task.brief,
            error: e.message,
          });
          emit({ type: 'kanban', phase: 'updated', task: updatedTask, workspaceId: task.workspaceId });
        }
      } finally {
        if (activeJobControllers.get(task.id) === ac) {
          activeJobControllers.delete(task.id);
        }
      }
    })();
  }

  const server = http.createServer(async (req, res) => {
    try {
      const sec = checkSecurity(req, getPort());
      if (!sec.ok) {
        return json(res, sec.status, { error: sec.error });
      }

      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = safeDecodePathname(url.pathname);
      const method = String(req.method || 'GET').toUpperCase();

      // --- Health & Recheck ---
      if (pathname === '/api/health' && method === 'GET') {
        const status = providers.getStatus();
        const activeWorkspace = store.getActiveWorkspace();
        return json(res, 200, {
          ...status,
          agents: roster.listActive().length,
          ruflo: memory.ruflo.available,
          rufloError: memory.ruflo.lastError,
          activeWorkspace,
          workspaces: store.listWorkspaces(),
        });
      }

      if (pathname === '/api/recheck' && method === 'POST') {
        await readOptionalJsonBody(req);
        const status = await providers.checkStatus();
        return json(res, 200, {
          ...status,
          ruflo: memory.ruflo.available,
          rufloError: memory.ruflo.lastError,
        });
      }

      // --- Settings ---
      if (pathname === '/api/settings' && method === 'GET') {
        return json(res, 200, {
          settings: store.getPublicSettings(),
          status: providers.getStatus(),
        });
      }

      if (pathname === '/api/settings' && method === 'POST') {
        const body = await readJsonBody(req);
        let settings;
        try {
          settings = await store.saveSettings(body);
        } catch (e) {
          return json(res, Number(e?.status) || 400, { error: e?.message || 'Yanlış ayarlar' });
        }

        const fullSettings = store.getSettings();
        const shouldForceMock = body.provider !== undefined
          ? body.provider === 'mock'
          : (fullSettings.provider === 'mock' || (forceMock && !body.apiKeys && !body.baseUrl));
        const status = await providers.reconfigure({
          ...fullSettings,
          forceMock: shouldForceMock,
        });

        if (body.autoStudy !== undefined) {
          learning.setAutoStudy(Boolean(body.autoStudy));
        }

        emit({ type: 'settings', settings, status });
        return json(res, 200, { settings, status });
      }

      // --- SSE Events ---
      if (pathname === '/api/events' && method === 'GET') {
        const status = providers.getStatus();
        const activeWorkspace = store.getActiveWorkspace();
        const wsId = activeWorkspace?.id || 'default';
        const activeRoster = roster.listActive();
        const learningDashboard = await learning.getOfficeLearningDashboard(activeRoster.map(a => a.id));

        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        });

        const snapshot = {
          type: 'snapshot',
          mode: status.mode,
          detail: status.detail,
          provider: status.provider,
          model: status.model,
          chatModel: status.chatModel,
          ruflo: memory.ruflo.available,
          rufloError: memory.ruflo.lastError,
          activeWorkspace,
          workspaces: store.listWorkspaces(),
          roster: activeRoster,
          alumni: roster.listAlumni(),
          settings: store.getPublicSettings(),
          learningDashboard,
          activeDiscussion: store.listDiscussions(wsId).find(d => d.status === 'running') || null,
          jobs: [...jobs.values()].slice(-30),
          campaign: store.getActiveCampaign(),
          kanban: store.listTasks(wsId),
          kpi: store.getKpi(wsId),
          usage: store.getUsageSummary(wsId),
        };
        res.write(`data: ${JSON.stringify(snapshot)}\n\n`);

        clients.add(res);
        const ka = setInterval(() => {
          try {
            if (res.destroyed || res.writableEnded) {
              clients.delete(res);
              clearInterval(ka);
              sseKeepAlives.delete(ka);
              return;
            }
            res.write(': ka\n\n');
          } catch {
            clients.delete(res);
            clearInterval(ka);
            sseKeepAlives.delete(ka);
          }
        }, 20000);
        ka.unref?.();
        sseKeepAlives.add(ka);

        const cleanupSse = () => {
          clients.delete(res);
          clearInterval(ka);
          sseKeepAlives.delete(ka);
        };
        req.on('close', cleanupSse);
        res.on('close', cleanupSse);
        return;
      }

      // --- Tasks & Kanban ---
      if (pathname === '/api/tasks' && method === 'GET') {
        const wsId = url.searchParams.get('workspaceId') || store.getActiveWorkspace()?.id || 'default';
        return json(res, 200, { workspaceId: wsId, tasks: store.listTasks(wsId) });
      }

      if (pathname === '/api/task' && method === 'POST') {
        const body = await readJsonBody(req);
        const agentId = String(body.agentId || '').trim();
        const agent = byId[agentId];
        const briefText = String(body.text ?? body.brief ?? '').trim();

        if (!agent) {
          return json(res, 400, { error: 'Belə agent yoxdur' });
        }
        if (!briefText || briefText.length > 2000) {
          return json(res, 400, { error: 'Tapşırıq mətni 1–2000 simvol olmalıdır' });
        }

        const ws = (body.workspaceId ? store.getWorkspace(body.workspaceId) : null) || store.getActiveWorkspace();
        const wsId = ws?.id || 'default';
        const ctxFilesRes = await readContextFiles(outDir, body.contextFiles);
        const title = String(body.title || '').trim() || (briefText.length > 60 ? `${briefText.slice(0, 57)}...` : briefText);

        const task = await store.createTask({
          workspaceId: wsId,
          agentId,
          title,
          brief: briefText,
          status: 'in_progress',
          contextFiles: ctxFilesRes.files,
        });

        const job = {
          id: task.id,
          taskId: task.id,
          workspaceId: wsId,
          agentId,
          text: briefText,
          status: 'running',
          done: false,
          output: '',
          file: null,
          createdAt: Date.now(),
        };
        trackJob(job);

        const status = providers.getStatus();
        emit({
          type: 'job',
          phase: 'start',
          jobId: job.id,
          taskId: task.id,
          agentId,
          text: briefText,
          mode: status.mode,
        });
        emit({ type: 'kanban', phase: 'created', task, workspaceId: wsId });

        const prompt = `TAPŞIRIQ: ${briefText}\n\nBu tapşırığı öz rolunda yerinə yetir və hazır nəticəni yaz.`;
        launchTaskExecution({
          task,
          job,
          agent,
          prompt,
          mockFn: () => mockTaskText(agent, briefText),
        });

        return json(res, 200, {
          jobId: job.id,
          taskId: task.id,
          task,
          mode: status.mode,
        });
      }

      const taskCancelMatch = pathname.match(/^\/api\/task\/([^/]+)\/cancel$/);
      if (taskCancelMatch && method === 'POST') {
        await readOptionalJsonBody(req);
        const taskId = taskCancelMatch[1];
        const task = store.getTask(taskId);
        const job = jobs.get(taskId) || [...jobs.values()].find(j => j.taskId === taskId);
        if (!task && !job) {
          return json(res, 404, { error: 'Tapşırıq tapılmadı' });
        }

        const ac = activeJobControllers.get(taskId) || (job ? activeJobControllers.get(job.id) : null);
        if (ac) {
          activeJobControllers.delete(taskId);
          if (job) activeJobControllers.delete(job.id);
          try { ac.abort(new Error('Dayandırıldı')); } catch {}
        }

        if (job && !job.done) {
          job.status = 'cancelled';
          job.done = true;
          job.error = 'Dayandırıldı';
        }

        const updatedTask = task
          ? await store.updateTask(task.id, { status: 'cancelled', error: 'Dayandırıldı' })
          : null;

        emit({
          type: 'job',
          phase: 'cancelled',
          jobId: job?.id || taskId,
          taskId: task?.id || taskId,
          agentId: task?.agentId || job?.agentId,
        });
        if (updatedTask) {
          emit({ type: 'kanban', phase: 'updated', task: updatedTask, workspaceId: updatedTask.workspaceId });
        }
        return json(res, 200, { ok: true, task: updatedTask });
      }

      const taskReviseMatch = pathname.match(/^\/api\/task\/([^/]+)\/revise$/);
      if (taskReviseMatch && method === 'POST') {
        const body = await readJsonBody(req);
        const taskId = taskReviseMatch[1];
        const feedback = String(body.feedback ?? body.text ?? '').trim();
        if (!feedback) {
          return json(res, 400, { error: 'Düzəliş üçün qeyd yazılmalıdır' });
        }

        const existingTask = store.getTask(taskId);
        if (!existingTask) {
          return json(res, 404, { error: 'Tapşırıq tapılmadı' });
        }
        const agent = byId[existingTask.agentId];
        if (!agent) {
          return json(res, 404, { error: 'Agent tapılmadı' });
        }
        if (activeJobControllers.has(taskId) || existingTask.status === 'in_progress') {
          return json(res, 409, { error: 'Tapşırıq hazırda icra olunur' });
        }

        let prevOutput = jobs.get(taskId)?.output || '';
        if (existingTask.outputFile) {
          const prevPath = resolveSafe(outDir, existingTask.outputFile, ['.md']);
          if (prevPath && existsSync(prevPath)) {
            prevOutput = await readFile(prevPath, 'utf8').catch(() => prevOutput);
          }
        }

        const ctxFilesInput = body.contextFiles !== undefined ? body.contextFiles : existingTask.contextFiles;
        const ctxFilesRes = await readContextFiles(outDir, ctxFilesInput);
        const updatedTask = await store.updateTask(taskId, {
          status: 'in_progress',
          contextFiles: ctxFilesRes.files,
          error: null,
        });

        const job = jobs.get(taskId) || {
          id: taskId,
          taskId,
          workspaceId: updatedTask.workspaceId,
          agentId: agent.id,
          text: updatedTask.brief,
          createdAt: Date.now(),
        };
        job.status = 'running';
        job.done = false;
        job.error = null;
        trackJob(job);

        const status = providers.getStatus();
        emit({
          type: 'job',
          phase: 'start',
          jobId: job.id,
          taskId: updatedTask.id,
          agentId: agent.id,
          text: updatedTask.brief,
          mode: status.mode,
          revising: true,
        });
        emit({ type: 'kanban', phase: 'updated', task: updatedTask, workspaceId: updatedTask.workspaceId });

        const prompt = [
          `TAPŞIRIQ: ${updatedTask.brief}`,
          '',
          'ƏVVƏLKİ NƏTİCƏN:',
          clip(prevOutput || '', 3200),
          '',
          `RƏHBƏRİN DÜZƏLİŞ QEYDİ: ${feedback}`,
          '',
          'Rəhbərin qeydini əsas götürərək nəticəni yenilə və tam, hazır versiyasını yaz.',
        ].join('\n');

        launchTaskExecution({
          task: updatedTask,
          job,
          agent,
          prompt,
          isRevision: true,
          feedback,
          mockFn: () => `${mockTaskText(agent, updatedTask.brief)}\n\n### Rəhbərin düzəlişinə əsasən yenilənmə\n- ${feedback}`,
        });

        return json(res, 200, {
          ok: true,
          jobId: job.id,
          taskId: updatedTask.id,
          task: updatedTask,
          mode: status.mode,
        });
      }

      const taskPatchMatch = pathname.match(/^\/api\/task\/([^/]+)$/);
      if (taskPatchMatch && method === 'PATCH') {
        const body = await readJsonBody(req);
        const taskId = taskPatchMatch[1];
        const existing = store.getTask(taskId);
        if (!existing) {
          return json(res, 404, { error: 'Tapşırıq tapılmadı' });
        }

        const patch = {};
        if (body.status !== undefined) {
          const st = String(body.status).trim();
          if (!VALID_TASK_STATUSES.has(st)) {
            return json(res, 400, { error: `Yanlış status: ${st}` });
          }
          patch.status = st;
        }
        if (body.title !== undefined) {
          patch.title = String(body.title).trim();
        }
        if (body.brief !== undefined) {
          patch.brief = String(body.brief).trim();
        }
        if (body.agentId !== undefined) {
          const nextAgentId = String(body.agentId).trim();
          if (!byId[nextAgentId]) {
            return json(res, 400, { error: 'Belə agent yoxdur' });
          }
          patch.agentId = nextAgentId;
        }

        const updated = await store.updateTask(taskId, patch);
        emit({ type: 'kanban', phase: 'updated', task: updated, workspaceId: updated.workspaceId });
        return json(res, 200, { task: updated });
      }

      // --- Campaigns ---
      if (pathname === '/api/campaign/templates' && method === 'GET') {
        return json(res, 200, { templates: campaigns.getTemplates() });
      }

      if (pathname === '/api/campaigns' && method === 'GET') {
        const wsId = url.searchParams.get('workspaceId') || store.getActiveWorkspace()?.id || 'default';
        return json(res, 200, {
          workspaceId: wsId,
          campaigns: store.listCampaigns(wsId),
          active: store.getActiveCampaign(),
        });
      }

      if (pathname === '/api/campaign' && method === 'POST') {
        const body = await readJsonBody(req);
        const templateId = String(body.templateId || 'full-launch').trim();
        const pauseAtCheckpoints = body.pauseAtCheckpoints !== undefined ? Boolean(body.pauseAtCheckpoints) : true;

        const rawBrief = body.brief !== undefined ? body.brief : body.name;
        const briefName = typeof rawBrief === 'string'
          ? rawBrief.trim()
          : String(rawBrief?.name || rawBrief?.title || body.name || '').trim();

        if (!briefName || briefName.length > 160) {
          return json(res, 400, { error: 'Kampaniya adı 1–160 simvol olmalıdır' });
        }

        const brief = typeof rawBrief === 'object' && rawBrief !== null
          ? { ...rawBrief, name: briefName }
          : briefName;

        const ws = (body.workspaceId ? store.getWorkspace(body.workspaceId) : null) || store.getActiveWorkspace();
        const camp = await campaigns.start({
          workspaceId: ws?.id || 'default',
          templateId,
          brief,
          pauseAtCheckpoints,
        });

        return json(res, 200, {
          campaignId: camp.id,
          campaign: camp,
          mode: providers.getStatus().mode,
        });
      }

      const campApproveMatch = pathname.match(/^\/api\/campaign\/([^/]+)\/approve$/);
      if (campApproveMatch && method === 'POST') {
        const body = await readOptionalJsonBody(req);
        const camp = await campaigns.approve(campApproveMatch[1], String(body.feedback || '').trim());
        return json(res, 200, { campaign: camp });
      }

      const campReviseMatch = pathname.match(/^\/api\/campaign\/([^/]+)\/revise$/);
      if (campReviseMatch && method === 'POST') {
        const body = await readJsonBody(req);
        const agentId = String(body.agentId || '').trim();
        const feedback = String(body.feedback || '').trim();
        const result = await campaigns.reviseStep(campReviseMatch[1], agentId, feedback);
        const wsId = result.campaign?.workspaceId || store.getActiveWorkspace()?.id || 'default';
        emit({ type: 'usage', workspaceId: wsId, usage: store.getUsageSummary(wsId) });
        return json(res, 200, result);
      }

      const campCancelMatch = pathname.match(/^\/api\/campaign\/([^/]+)\/cancel$/);
      if (campCancelMatch && method === 'POST') {
        await readOptionalJsonBody(req);
        const camp = await campaigns.cancel(campCancelMatch[1]);
        return json(res, 200, { campaign: camp });
      }

      // --- Chat ---
      if (pathname === '/api/chat' && method === 'GET') {
        const agentId = url.searchParams.get('agentId') || '';
        if (!byId[agentId]) {
          return json(res, 404, { error: 'Agent tapılmadı' });
        }
        const wsId = url.searchParams.get('workspaceId') || store.getActiveWorkspace()?.id || 'default';
        return json(res, 200, {
          agentId,
          workspaceId: wsId,
          messages: store.getChat(wsId, agentId),
        });
      }

      if (pathname === '/api/chat' && method === 'DELETE') {
        const agentId = url.searchParams.get('agentId') || '';
        if (!byId[agentId]) {
          return json(res, 404, { error: 'Agent tapılmadı' });
        }
        const wsId = url.searchParams.get('workspaceId') || store.getActiveWorkspace()?.id || 'default';
        await store.clearChat(wsId, agentId);
        return json(res, 200, { ok: true, agentId, workspaceId: wsId });
      }

      if (pathname === '/api/chat' && method === 'POST') {
        const body = await readJsonBody(req);
        const agentId = String(body.agentId || '').trim();
        const agent = byId[agentId];
        const msg = String(body.message ?? '').trim();
        const activity = String(body.activity || '').slice(0, 200);

        if (!agent || !msg || msg.length > 1000) {
          return json(res, 400, { error: 'Yanlış sorğu' });
        }

        const ws = (body.workspaceId ? store.getWorkspace(body.workspaceId) : null) || store.getActiveWorkspace();
        const wsId = ws?.id || 'default';

        const storedBefore = store.getChat(wsId, agentId);
        const history = Array.isArray(body.history) && body.history.length > 0 ? body.history : storedBefore;

        await store.appendChat(wsId, agentId, { role: 'me', text: msg });

        const status = providers.getStatus();
        res.writeHead(200, {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'no-cache',
          'x-mode': status.mode,
        });

        const ac = new AbortController();
        let streamFinished = false;
        const onReqClose = () => {
          if (!req.complete && !streamFinished) {
            ac.abort(new Error('Dayandırıldı'));
          }
        };
        const onResClose = () => {
          if (!res.writableFinished && !streamFinished) {
            ac.abort(new Error('Dayandırıldı'));
          }
        };
        req.on('close', onReqClose);
        res.on('close', onResClose);

        let sent = 0;
        try {
          const [recentMem, recalledMem, lessonMem, sharedMem, dash] = await Promise.all([
            memory.recent(agent.id, 8, { workspaceId: wsId }),
            memory.recall(agent.id, msg, 4, { workspaceId: wsId }),
            memory.lessons(agent.id, 4, wsId),
            memory.recentShared(4, wsId),
            learning.getAgentDashboard(agent.id).catch(() => null),
          ]);

          const company = formatWorkspaceContext(ws);
          const mem = memoryBlock(recentMem, recalledMem, lessonMem, sharedMem);
          const levelInfo = dash ? `Neyron təlim səviyyən: Səviyyə ${dash.level} · ${dash.epochs} öyrənmə epoxası` : '';
          const system = chatSystem(agent, company, mem, activity, colleagues(), levelInfo);
          const convo = history
            .slice(-10)
            .map(h => `${h.role === 'me' ? WORLD.boss : agent.name}: ${String(h.text ?? '').slice(0, 500)}`)
            .join('\n');
          const prompt = `${convo ? `Bu söhbətin əvvəli:\n${convo}\n\n` : ''}${WORLD.boss}: ${msg}\n\n${agent.name} olaraq cavab ver:`;

          const defaultChatModel = providers.getStatus().chatModel || chatModel;
          const { model: agentChatModel, providerOverride } = resolveAgentProviderModel(agent, defaultChatModel);
          const result = await providers.run({
            model: agentChatModel,
            providerOverride,
            system,
            prompt,
            timeoutMs: 90000,
            signal: ac.signal,
            onDelta: (acc) => {
              if (ac.signal.aborted || res.writableEnded) return;
              const chunk = acc.slice(sent);
              if (chunk) {
                res.write(chunk);
                sent = acc.length;
              }
            },
            mockFn: () => `${MOCK_CHAT[Math.floor(Math.random() * MOCK_CHAT.length)]} _(demo)_`,
          });

          const full = result.text || '';
          if (full.length > sent && !ac.signal.aborted && !res.writableEnded) {
            res.write(full.slice(sent));
          }

          await store.appendChat(wsId, agentId, {
            role: 'agent',
            text: full,
            model: result.model,
            provider: result.provider,
          });
          await store.recordUsage({
            workspaceId: wsId,
            agentId,
            kind: 'chat',
            model: result.model,
            provider: result.provider,
            ...result.usage,
          });
          await Promise.resolve(
            memory.remember(
              agentId,
              `Rəhbər mənimlə danışdı: "${msg.slice(0, 160)}". Mən dedim: ${full.replace(/\*[^*]*\*/g, '').slice(0, 220)}`,
              'sohbet',
              { workspaceId: wsId },
            ),
          ).catch(() => {});

          await learning.trainStep(agentId, {
            text: `${msg}\n${full}`,
            topic: msg.slice(0, 140),
            reward: 0.85,
            kind: 'chat',
          }).catch(() => {});
          const chatDash = await learning.recordActivity(agentId, 'chat', {
            topic: msg.slice(0, 140),
          }).catch(() => null);
          if (chatDash) {
            emit({ type: 'learning', phase: 'chat', agentId, dashboard: chatDash });
          }

          emit({ type: 'chat', agentId, workspaceId: wsId, message: msg.slice(0, 160) });
          emit({ type: 'usage', workspaceId: wsId, usage: store.getUsageSummary(wsId) });
        } catch (e) {
          if (!ac.signal.aborted && !res.writableEnded) {
            res.write(`\n\n⚠️ ${e.message}`);
          }
        } finally {
          streamFinished = true;
          req.off('close', onReqClose);
          res.off('close', onResClose);
          if (!res.writableEnded) res.end();
        }
        return;
      }

      // --- Roster (Hire / Fire) ---
      if (pathname === '/api/roster' && method === 'GET') {
        return json(res, 200, {
          active: roster.listActive(),
          alumni: roster.listAlumni(),
        });
      }

      if (pathname === '/api/roster/hire' && method === 'POST') {
        const body = await readJsonBody(req);
        const agent = await roster.hireAgent(body);
        await learning.ensureAgentComputer(agent);
        const dashboard = await learning.getAgentDashboard(agent.id);
        emit({
          type: 'roster',
          phase: 'hire',
          agent,
          active: roster.listActive(),
          alumni: roster.listAlumni(),
        });
        return json(res, 200, { agent, dashboard });
      }

      const rosterFireMatch = pathname.match(/^\/api\/roster\/([^/]+)\/fire$/);
      if (rosterFireMatch && method === 'POST') {
        const body = await readOptionalJsonBody(req);
        const agentId = rosterFireMatch[1];
        const agent = await roster.fireAgent(agentId, String(body.reason || '').trim());

        for (const [taskId, ac] of activeJobControllers.entries()) {
          const t = store.getTask(taskId);
          const j = jobs.get(taskId);
          if (t?.agentId === agentId || j?.agentId === agentId) {
            try { ac.abort(new Error('Dayandırıldı')); } catch {}
            activeJobControllers.delete(taskId);
          }
        }

        emit({
          type: 'roster',
          phase: 'fire',
          agentId,
          agent,
          active: roster.listActive(),
          alumni: roster.listAlumni(),
        });
        return json(res, 200, { agent });
      }

      // --- Marketplace ---
      if (pathname === '/api/marketplace' && method === 'GET') {
        return json(res, 200, {
          listings: marketplace.listListings(),
          active: roster.listActive(),
          alumni: roster.listAlumni(),
        });
      }

      if (pathname === '/api/marketplace/publish' && method === 'POST') {
        const body = await readJsonBody(req);
        const agentId = String(body.agentId || '').trim();
        const listing = await marketplace.publishAgent(agentId, {
          pitch: body.pitch,
          author: body.author,
          priceLabel: body.priceLabel,
        });
        return json(res, 200, { listing });
      }

      if (pathname === '/api/marketplace/hire' && method === 'POST') {
        const body = await readJsonBody(req);
        const listingId = String(body.listingId || body.id || '').trim();
        const { agent, dashboard } = await marketplace.hireFromListing(listingId);
        emit({
          type: 'roster',
          phase: 'hire',
          agent,
          active: roster.listActive(),
          alumni: roster.listAlumni(),
        });
        return json(res, 200, { agent, dashboard });
      }

      if (pathname === '/api/marketplace/import' && method === 'POST') {
        const body = await readJsonBody(req, 2_000_000);
        const bundle = body?.bundle && typeof body.bundle === 'object' ? body.bundle : body;
        const autoHire = body?.autoHire !== undefined ? Boolean(body.autoHire) : true;
        const result = await marketplace.importBundle(bundle, { autoHire });
        if (autoHire && result.agent) {
          emit({
            type: 'roster',
            phase: 'hire',
            agent: result.agent,
            active: roster.listActive(),
            alumni: roster.listAlumni(),
          });
        }
        return json(res, 200, result);
      }

      if (pathname === '/api/marketplace/export' && method === 'GET') {
        const id = url.searchParams.get('id') || '';
        const bundle = await marketplace.exportBundle(id);
        if (url.searchParams.get('download') === '1') {
          const safeId = String(bundle.agent?.id || id || 'agent').replace(/[^a-zA-Z0-9_-]/g, '-');
          res.writeHead(200, {
            'content-type': 'application/json; charset=utf-8',
            'content-disposition': `attachment; filename="${safeId}.agent.json"`,
          });
          return res.end(JSON.stringify(bundle, null, 2));
        }
        return json(res, 200, bundle);
      }

      // --- Agent Computer, Skills & Learning ---
      if (pathname === '/api/agent/computer' && method === 'GET') {
        const id = url.searchParams.get('id') || '';
        assertRosterAgent(id);
        const [files, dashboard] = await Promise.all([
          learning.listComputerFiles(id),
          learning.getAgentDashboard(id),
        ]);
        return json(res, 200, { files, dashboard });
      }

      if (pathname === '/api/agent/computer/file' && method === 'GET') {
        const id = url.searchParams.get('id') || '';
        assertRosterAgent(id);
        const f = url.searchParams.get('f') || '';
        const file = await learning.readComputerFile(id, f);
        return json(res, 200, file);
      }

      if (pathname === '/api/agent/computer/file' && method === 'POST') {
        const body = await readJsonBody(req);
        const agentId = String(body.agentId || body.id || '').trim();
        assertRosterAgent(agentId);
        const relPath = String(body.path || '').trim();
        const content = String(body.content ?? '');
        const writeRes = await learning.writeComputerFile(agentId, relPath, content);
        const file = { path: writeRes.path, size: writeRes.size, updatedAt: writeRes.updatedAt };
        emit({ type: 'learning', phase: 'file', agentId, path: writeRes.path, dashboard: writeRes.dashboard });
        return json(res, 200, { file, dashboard: writeRes.dashboard });
      }

      if (pathname === '/api/agent/computer/file' && method === 'DELETE') {
        const id = url.searchParams.get('id') || '';
        assertRosterAgent(id);
        const f = url.searchParams.get('f') || '';
        await learning.deleteComputerFile(id, f);
        const dashboard = await learning.getAgentDashboard(id);
        return json(res, 200, { ok: true, dashboard });
      }

      if (pathname === '/api/agent/skills' && method === 'GET') {
        const id = url.searchParams.get('id') || '';
        assertRosterAgent(id);
        const [skills, dashboard] = await Promise.all([
          learning.listSkills(id),
          learning.getAgentDashboard(id),
        ]);
        return json(res, 200, { skills, dashboard });
      }

      if (pathname === '/api/agent/skills' && method === 'POST') {
        const body = await readJsonBody(req);
        const agentId = String(body.agentId || body.id || '').trim();
        assertRosterAgent(agentId);
        const { skill, dashboard } = await learning.addSkill(agentId, {
          name: body.name,
          description: body.description,
          instructions: body.instructions,
          tags: body.tags,
        });
        const skills = await learning.listSkills(agentId);
        emit({ type: 'learning', phase: 'skill', agentId, skill, dashboard });
        return json(res, 200, { skill, skills, dashboard });
      }

      if (pathname === '/api/agent/skills' && method === 'PATCH') {
        const body = await readJsonBody(req);
        const agentId = String(body.agentId || body.id || '').trim();
        assertRosterAgent(agentId);
        const skillId = String(body.skillId || '').trim();
        const skills = await learning.toggleSkill(agentId, skillId, body.active);
        return json(res, 200, { skills });
      }

      if (pathname === '/api/agent/skills' && method === 'DELETE') {
        const id = url.searchParams.get('id') || '';
        assertRosterAgent(id);
        const skillId = url.searchParams.get('skillId') || '';
        const skills = await learning.deleteSkill(id, skillId);
        return json(res, 200, { skills });
      }

      if (pathname === '/api/agent/dashboard' && method === 'GET') {
        const id = url.searchParams.get('id') || '';
        assertRosterAgent(id);
        const [dashboard, skills] = await Promise.all([
          learning.getAgentDashboard(id),
          learning.listSkills(id),
        ]);
        return json(res, 200, { dashboard, skills });
      }

      if (pathname === '/api/learning/dashboard' && method === 'GET') {
        const dashboard = await learning.getOfficeLearningDashboard(roster.listActive().map(a => a.id));
        return json(res, 200, dashboard);
      }

      // --- Research, Discussions & Consult ---
      if (pathname === '/api/research' && method === 'POST') {
        const body = await readJsonBody(req);
        const agentId = String(body.agentId || '').trim();
        const agent = byId[agentId];
        if (!agent) {
          return json(res, 404, { error: 'Agent tapılmadı' });
        }
        const topic = String(body.topic || '').trim();
        if (!topic) {
          return json(res, 400, { error: 'Araşdırma mövzusu tələb olunur' });
        }
        const urls = Array.isArray(body.urls) ? body.urls : [];
        const ws = (body.workspaceId ? store.getWorkspace(body.workspaceId) : null) || store.getActiveWorkspace();
        const wsId = ws?.id || 'default';

        const ac = new AbortController();
        activeResearchControllers.add(ac);
        void research.conductResearch({
          agent,
          topic,
          urls,
          workspaceId: wsId,
          signal: ac.signal,
        })
          .catch(() => {})
          .finally(() => {
            activeResearchControllers.delete(ac);
          });

        return json(res, 200, { ok: true, started: true, agentId, topic });
      }

      if (pathname === '/api/discussions' && method === 'GET') {
        const wsId = url.searchParams.get('workspaceId') || store.getActiveWorkspace()?.id || 'default';
        return json(res, 200, { discussions: store.listDiscussions(wsId) });
      }

      if (pathname === '/api/discussion' && method === 'POST') {
        const body = await readJsonBody(req);
        const ws = (body.workspaceId ? store.getWorkspace(body.workspaceId) : null) || store.getActiveWorkspace();
        const wsId = ws?.id || 'default';
        const discussion = await discussions.start({
          workspaceId: wsId,
          topic: body.topic,
          goal: body.goal,
          participantIds: body.participantIds,
          rounds: body.rounds,
          includeResearch: body.includeResearch !== undefined ? Boolean(body.includeResearch) : true,
        });
        return json(res, 200, { discussionId: discussion.id, discussion });
      }

      const discCancelMatch = pathname.match(/^\/api\/discussion\/([^/]+)\/cancel$/);
      if (discCancelMatch && method === 'POST') {
        await readOptionalJsonBody(req);
        const discussion = await discussions.cancel(discCancelMatch[1]);
        return json(res, 200, { ok: true, discussion });
      }

      if (pathname === '/api/consult' && method === 'POST') {
        const body = await readJsonBody(req);
        const ws = (body.workspaceId ? store.getWorkspace(body.workspaceId) : null) || store.getActiveWorkspace();
        const wsId = ws?.id || 'default';
        const result = await discussions.consult({
          workspaceId: wsId,
          fromAgentId: String(body.fromAgentId || '').trim(),
          toAgentId: String(body.toAgentId || '').trim(),
          question: body.question,
        });
        return json(res, 200, { answer: result.answer, usage: result.usage });
      }

      // --- Agent Memory Inspection ---
      if (pathname === '/api/agent' && method === 'GET') {
        const id = url.searchParams.get('id') || '';
        if (!byId[id]) {
          return json(res, 404, { error: 'Yoxdur' });
        }
        const wsId = url.searchParams.get('workspaceId') || store.getActiveWorkspace()?.id || 'default';
        const [recentMem, lessonMem, sharedMem, memCount] = await Promise.all([
          memory.recent(id, 12, { workspaceId: wsId }),
          memory.lessons(id, 8, wsId),
          memory.recentShared(8, wsId),
          memory.count(id, { workspaceId: wsId }),
        ]);
        return json(res, 200, {
          memories: recentMem.reverse(),
          lessons: lessonMem.reverse(),
          sharedMemories: sharedMem.reverse(),
          count: memCount,
          ruflo: memory.ruflo.available,
          rufloError: memory.ruflo.lastError,
        });
      }

      // --- Workspaces ---
      if (pathname === '/api/workspaces' && method === 'GET') {
        const active = store.getActiveWorkspace();
        return json(res, 200, {
          activeId: active?.id || 'default',
          activeWorkspace: active,
          workspaces: store.listWorkspaces(),
        });
      }

      if (pathname === '/api/workspaces' && (method === 'POST' || method === 'PUT')) {
        const body = await readJsonBody(req);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return json(res, 400, { error: 'İş sahəsi obyekti tələb olunur' });
        }
        const saved = await store.saveWorkspace(body);
        if (body.activate) {
          await store.setActiveWorkspace(saved.id);
        }
        const active = store.getActiveWorkspace();
        const workspaces = store.listWorkspaces();
        emit({ type: 'workspace', phase: 'saved', workspace: saved, activeWorkspace: active, workspaces });
        return json(res, 200, { workspace: saved, activeWorkspace: active, workspaces });
      }

      if (pathname === '/api/workspaces/active' && method === 'POST') {
        const body = await readJsonBody(req);
        const id = String(body.id || body.workspaceId || '').trim();
        if (!id) {
          return json(res, 400, { error: 'İş sahəsi ID-si tələb olunur' });
        }
        try {
          const active = await store.setActiveWorkspace(id);
          const workspaces = store.listWorkspaces();
          const kanban = store.listTasks(active.id);
          const kpi = store.getKpi(active.id);
          const usage = store.getUsageSummary(active.id);
          emit({
            type: 'workspace',
            phase: 'activated',
            activeWorkspace: active,
            workspaces,
            kanban,
            kpi,
            usage,
          });
          return json(res, 200, { activeWorkspace: active, workspaces, kanban, kpi, usage });
        } catch (e) {
          return json(res, 404, { error: e.message });
        }
      }

      const wsDeleteMatch = pathname.match(/^\/api\/workspaces\/([^/]+)$/);
      if (wsDeleteMatch && method === 'DELETE') {
        const wsId = wsDeleteMatch[1];
        try {
          const deleted = await store.deleteWorkspace(wsId);
          if (!deleted) {
            return json(res, 404, { error: 'İş sahəsi tapılmadı' });
          }
          const active = store.getActiveWorkspace();
          const workspaces = store.listWorkspaces();
          emit({
            type: 'workspace',
            phase: 'deleted',
            deletedId: wsId,
            activeWorkspace: active,
            workspaces,
          });
          return json(res, 200, { ok: true, ...deleted, activeWorkspace: active, workspaces });
        } catch (e) {
          return json(res, 400, { error: e.message });
        }
      }

      // --- KPI & Metrics ---
      if (pathname === '/api/kpi' && method === 'GET') {
        const wsId = url.searchParams.get('workspaceId') || store.getActiveWorkspace()?.id || 'default';
        return json(res, 200, { workspaceId: wsId, kpi: store.getKpi(wsId) });
      }

      if (pathname === '/api/kpi' && method === 'POST') {
        const body = await readJsonBody(req);
        const wsId = String(body.workspaceId || store.getActiveWorkspace()?.id || 'default').trim();
        const kpiInput = body.kpi && typeof body.kpi === 'object' ? body.kpi : body;
        const saved = await store.setKpi(wsId, kpiInput);
        emit({ type: 'kpi', workspaceId: wsId, kpi: saved });
        return json(res, 200, { workspaceId: wsId, kpi: saved });
      }

      if (pathname === '/api/kpi/csv' && method === 'POST') {
        const body = await readJsonBody(req, 500000);
        const csvText = typeof body.csv === 'string' ? body.csv : (typeof body.text === 'string' ? body.text : '');
        const wsId = String(body.workspaceId || store.getActiveWorkspace()?.id || 'default').trim();
        let parsed;
        try {
          parsed = parseKpiCsv(csvText);
        } catch (e) {
          return json(res, 400, { error: e.message });
        }
        const saved = await store.setKpi(wsId, parsed);
        emit({ type: 'kpi', workspaceId: wsId, kpi: saved });
        return json(res, 200, { workspaceId: wsId, kpi: saved });
      }

      if (pathname === '/api/metrics' && method === 'GET') {
        const wsId = url.searchParams.get('workspaceId') || store.getActiveWorkspace()?.id || 'default';
        return json(res, 200, {
          usage: store.getUsageSummary(wsId),
          kpi: store.getKpi(wsId),
        });
      }

      // --- Outputs ---
      if (pathname === '/api/outputs' && method === 'GET') {
        const list = [];
        for (const sub of ['tapsiriqlar', 'kampaniyalar', 'arasdirmalar', 'muzakireler']) {
          const base = path.join(outDir, sub);
          if (!existsSync(base)) continue;
          const walk = async (dirPath) => {
            for (const name of await readdir(dirPath)) {
              const full = path.join(dirPath, name);
              const s = await stat(full);
              if (s.isDirectory()) {
                await walk(full);
              } else if (name.endsWith('.md')) {
                list.push({
                  f: path.relative(outDir, full).split(path.sep).join('/'),
                  t: s.mtimeMs,
                });
              }
            }
          };
          await walk(base);
        }
        return json(res, 200, list.sort((a, b) => b.t - a.t).slice(0, 100));
      }

      if (pathname === '/api/output' && method === 'GET') {
        const rel = url.searchParams.get('f') || '';
        const full = resolveSafe(outDir, rel, ['.md']);
        if (!full || !existsSync(full)) {
          return json(res, 404, { error: 'Tapılmadı' });
        }
        const st = await stat(full).catch(() => null);
        if (!st || !st.isFile()) {
          return json(res, 404, { error: 'Tapılmadı' });
        }
        res.writeHead(200, { 'content-type': MIME['.md'] });
        return res.end(await readFile(full));
      }

      // Unknown /api/* route
      if (pathname.startsWith('/api/')) {
        return json(res, 404, { error: 'API marşrutu tapılmadı' });
      }

      // --- Static files from public/ ---
      if (method !== 'GET' && method !== 'HEAD') {
        return json(res, 405, { error: 'Metod dəstəklənmir' });
      }

      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const file = resolveSafe(publicDir, rel);
      if (!file || !existsSync(file)) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        return res.end('404');
      }
      const st = await stat(file).catch(() => null);
      if (!st || !st.isFile()) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        return res.end('404');
      }

      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, {
        'content-type': MIME[ext] || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      return res.end(method === 'HEAD' ? undefined : await readFile(file));
    } catch (e) {
      if (res.headersSent) {
        if (!res.writableEnded) res.end();
        return;
      }
      json(res, Number(e?.status) || 500, { error: e?.message || 'Daxili server xətası' });
    }
  });

  async function start() {
    await providers.checkStatus();
    if (!server.listening) {
      await new Promise((resolve, reject) => {
        const onErr = (err) => {
          server.off('listening', onListen);
          reject(err);
        };
        const onListen = () => {
          server.off('error', onErr);
          const addr = server.address();
          if (addr && typeof addr === 'object' && typeof addr.port === 'number') {
            boundPort = addr.port;
          }
          resolve();
        };
        server.once('error', onErr);
        server.once('listening', onListen);
        server.listen(port, host);
      });
    }
    return { port: getPort(), host };
  }

  async function stop() {
    learning.stopAutoStudy();

    const activeDisc = store.listDiscussions().find(d => d.status === 'running');
    if (activeDisc) {
      await discussions.cancel(activeDisc.id).catch(() => {});
    }

    const activeCamp = store.getActiveCampaign();
    if (activeCamp) {
      await campaigns.cancel(activeCamp.id).catch(() => {});
    }

    for (const [jobId, ac] of activeJobControllers.entries()) {
      try { ac.abort(new Error('Server dayandırıldı')); } catch {}
      activeJobControllers.delete(jobId);
    }

    for (const ac of activeResearchControllers) {
      try { ac.abort(new Error('Server dayandırıldı')); } catch {}
    }
    activeResearchControllers.clear();

    providers.killAllActive();

    for (const c of [...clients]) {
      try { c.end(); } catch {}
      clients.delete(c);
    }
    for (const ka of sseKeepAlives) {
      clearInterval(ka);
    }
    sseKeepAlives.clear();

    if (server.listening) {
      await new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      });
    }
  }

  return {
    server,
    start,
    stop,
    store,
    memory,
    providers,
    campaigns,
    roster,
    learning,
    research,
    marketplace,
    discussions,
    getPort,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = await createServer();
  await app.start();
  const status = app.providers.getStatus();
  const outDir = path.join(DEFAULT_ROOT, 'outputs');
  console.log(`🏢 Marketinq HQ: http://localhost:${app.getPort()}`);
  console.log(`   Rejim: ${status.mode} (${status.provider}) — ${status.detail}`);
  console.log(`   Nəticələr: ${outDir}`);
  console.log(`   Yaddaş: ${app.memory.ruflo.available ? 'Ruflo (AgentDB)' : 'yalnız yerli JSONL'} → ${app.memory.dir}`);

  const shutdown = async () => {
    await app.stop().catch(() => {});
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
