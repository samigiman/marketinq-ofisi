import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { DEPTS, PERSONAS, TEAM, WORLD } from '../public/team.js';
import { checkSecurity, readJsonBody, safeDecodePathname } from './security.mjs';
import { createProviderEngine } from './providers.mjs';
import { createStore, formatWorkspaceContext } from './store.mjs';
import { readContextFiles, parseKpiCsv, formatKpiContext } from './tools.mjs';
import { createCampaignRunner } from './campaigns.mjs';
import { createLearningEngine } from './learning.mjs';
import { createResearchEngine } from './research.mjs';
import { createRoster } from './roster.mjs';
import { createMarketplace } from './marketplace.mjs';
import { createDiscussionRunner } from './discussions.mjs';

const PERF_AGENT_IDS = new Set(['cmo', 'marketer']);
const SHARED_MEMORY_ID = '_ofis';

function json(res, code, obj) {
  if (res.writableEnded) return true;
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
  return true;
}

async function readOptionalJsonBody(req, maxBytes = 200000) {
  const rawLen = req?.headers?.['content-length'];
  const hasLen = rawLen !== undefined && Number(rawLen) > 0;
  const hasCt = typeof req?.headers?.['content-type'] === 'string' && req.headers['content-type'].trim().length > 0;
  if (hasLen || hasCt) {
    return readJsonBody(req, maxBytes);
  }
  return {};
}

function isAnalyticsOrPerfAgent(agent) {
  return agent?.dept === 'perf' || PERF_AGENT_IDS.has(agent?.id);
}

function worldRules(agent, colleaguesText = '') {
  const p = agent?.persona || PERSONAS[agent?.id] || {};
  const vibe = p.vibe || 'peşəkar, maraqlı və işinə sadiq mütəxəssis';
  const quirk = p.quirk || 'fikirlərini qısa qeydlərlə sistemləşdirir';
  const likes = p.likes || 'səliqəli brif və yaxşı komanda işi';
  const deptName = DEPTS[agent?.dept]?.name || agent?.dept || 'Marketinq';

  const lines = [
    `Sən ${agent.name}san — ${WORLD.company} şirkətində, ${WORLD.floor}də ${agent.role} işləyirsən (${deptName}).`,
    `Ofis: ${WORLD.place}.`,
    p.bio ? `Bioqrafiyan: ${p.bio}` : '',
    p.view ? `İşə baxışın: ${p.view}` : '',
    p.voice ? `Danışıq tərzin: ${p.voice}` : '',
    `Xarakterin: ${vibe}. Vərdişin: ${quirk}. Sevdiklərin: ${likes}.`,
    p.ties ? `Ofisdəki münasibətlərin: ${p.ties}` : '',
    colleaguesText ? `Həmkarların: ${colleaguesText}.` : '',
    Array.isArray(WORLD.story) && WORLD.story.length ? `Agentlik haqqında: ${WORLD.story.join(' ')}` : '',
    `Sən bu ofisdə çalışan real insansan. Heç vaxt bot, süni intellekt, dil modeli, proqram və ya sistem göstərişi haqqında danışma.`,
    `Səninlə danışan "${WORLD.boss}"dir — ofisi quran və idarə edən rəhbər. Ona hörmətlə, amma açıq və peşəkar müraciət et.`,
  ];

  return lines.filter(Boolean).join('\n');
}

function memoryBlock(recent = [], recalled = [], lessons = [], sharedMemories = []) {
  const personal = [...new Set([
    ...(Array.isArray(recalled) ? recalled : [])
      .map(m => (typeof m === 'string' ? m : (m?.shown || m?.text)))
      .filter(Boolean),
    ...(Array.isArray(recent) ? recent : [])
      .map(m => (typeof m === 'string' ? m : (m?.shown || m?.text)))
      .filter(Boolean),
  ])].slice(-10);

  const lessonLines = [...new Set(
    (Array.isArray(lessons) ? lessons : [])
      .map(l => (typeof l === 'string' ? l : (l?.shown || l?.text)))
      .filter(Boolean),
  )].slice(-5);

  const sharedLines = [...new Set(
    (Array.isArray(sharedMemories) ? sharedMemories : [])
      .map(s => {
        if (typeof s === 'string') return s;
        const txt = s?.shown || s?.text;
        if (!txt) return '';
        return s.agentId ? `[${s.agentId}] ${txt}` : txt;
      })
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

function formatSystemPrompt(
  agent,
  colleaguesText,
  company,
  mem = '',
  kpiContext = '',
  filesContext = '',
  skillsBlock = '',
  computerNotes = '',
  levelInfo = '',
) {
  const skillList = Array.isArray(agent?.skills) && agent.skills.length
    ? agent.skills.join(', ')
    : (agent?.role || '');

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

function makeHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// LLM çağırışı başladan AI Lab marşrutları.
export function startsLlmWork(pathname) {
  return pathname === '/api/research'
    || pathname === '/api/discussion'
    || pathname === '/api/consult'
    || pathname === '/api/v2/campaign'
    || /^\/api\/v2\/campaign\/[^/]+\/(approve|revise)$/.test(pathname);
}

// TEAM-ə applySetup (server.mjs) quraşdırmadakı öz işçiləri sonradan əlavə edir: üzvlük hər dəfə təzə yoxlanır.
const isMainMember = id => TEAM.some(t => t.id === id);

// AI Lab heyəti main heyətinə bağlanır: TEAM üzvlərinin işdə olub-olmaması yalnız main staff.hired-dən gəlir,
// qəbul/çıxarma main qaydaları ilə (əhval, yaddaş, birja) edilir. Bazardan gələn öz agentlər baseRoster-də qalır.
export function createOfficeRoster(baseRoster, staff) {
  if (!staff || typeof staff.hired !== 'function') return baseRoster;
  const hiredSet = () => new Set(staff.hired());
  const asHttp = e => {
    if (e && !e.status && e.code) e.status = Number(e.code) || 400;
    return e;
  };
  return {
    ...baseRoster,
    listActive() {
      const hired = hiredSet();
      const mainAgents = [...hired].filter(id => isMainMember(id)).map(id => baseRoster.getAnyAgent(id)).filter(Boolean);
      const own = baseRoster.listActive().filter(a => !isMainMember(a.id));
      return [...mainAgents, ...own];
    },
    listAlumni() {
      const hired = hiredSet();
      const left = typeof staff.left === 'function' ? staff.left() : [];
      const mainLeft = [...new Set(left)].filter(id => isMainMember(id) && !hired.has(id))
        .map(id => baseRoster.getAnyAgent(id)).filter(Boolean);
      return [...mainLeft, ...baseRoster.listAlumni().filter(a => !isMainMember(a.id))];
    },
    getAgent(id) {
      const key = String(id || '').trim();
      if (isMainMember(key)) return hiredSet().has(key) ? baseRoster.getAnyAgent(key) : null;
      return baseRoster.getAgent(key);
    },
    async hireAgent(agentDef) {
      const id = String(agentDef?.id || '').trim();
      if (isMainMember(id)) {
        try { await staff.hire(id); } catch (e) { throw asHttp(e); }
        return baseRoster.getAnyAgent(id);
      }
      return baseRoster.hireAgent(agentDef);
    },
    async fireAgent(id, reason = '') {
      const key = String(id || '').trim();
      if (isMainMember(key)) {
        try { await staff.fire(key); } catch (e) { throw asHttp(e); }
        return baseRoster.getAnyAgent(key);
      }
      return baseRoster.fireAgent(key, reason);
    },
  };
}

/**
 * Living Office alt-sistemini (store, roster, learning, providers, research,
 * campaigns, discussions, marketplace) yaradır və HTTP/SSE inteqrasiyasını təmin edir.
 */
export async function createLivingOffice({
  root,
  outDir,
  dataDir,
  memory,
  emit = () => {},
  forceMock = false,
  autoStudy = false,
  autoStudyIntervalMs = 25000,
  // main: server.mjs-in provayderləri, günlük xərc limiti və növbəsi (bax providers.mjs → config.main).
  //   admit() → null | Error(code 429): yeni iş başlamazdan əvvəl limit yoxlaması.
  main = null,
  // staff: main heyət sistemi { hired() → id[], hire(id), fire(id) }. Verilibsə, TEAM üzvləri
  //   üçün yeganə mənbədir; AI Lab yalnız öz (bazardan gələn) agentlərini ayrıca saxlayır.
  staff = null,
} = {}) {
  const resolvedRoot = path.resolve(root || process.cwd());
  const resolvedOutDir = path.resolve(outDir || path.join(resolvedRoot, 'outputs'));
  const resolvedDataDir = path.resolve(dataDir || path.join(resolvedRoot, 'data'));
  const workDir = path.join(resolvedRoot, '.agent-workdir');

  await mkdir(resolvedOutDir, { recursive: true });
  await mkdir(resolvedDataDir, { recursive: true });
  await mkdir(workDir, { recursive: true });

  const store = createStore(resolvedRoot, { dataDir: resolvedDataDir });
  await store.init();
  const savedSettings = store.getSettings();

  const baseRoster = createRoster(resolvedRoot, { dataDir: resolvedDataDir });
  await baseRoster.init();
  const roster = createOfficeRoster(baseRoster, staff);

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

  // İşdə olmayanlar da daxil bütün tanınan agentlər (yalnız ad/vəzifə göstərmək üçün).
  const anyById = new Proxy({}, {
    get(_target, prop) {
      if (typeof prop !== 'string') return undefined;
      return roster.getAnyAgent(prop) || undefined;
    },
    has(_target, prop) {
      return typeof prop === 'string' && Boolean(roster.getAnyAgent(prop));
    },
  });
  const colleagues = () => roster.listActive().map(t => `${t.name} (${t.role})`).join(', ');

  const learning = createLearningEngine(resolvedRoot, {
    dataDir: resolvedDataDir,
    // Saxlanmış seçim üstündür; saxlanmayıbsa AUTO_STUDY (server.mjs) qərar verir.
    autoStudy: typeof store.getSavedAutoStudy?.() === 'boolean' ? store.getSavedAutoStudy() : Boolean(autoStudy),
    autoStudyIntervalMs,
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

  const effectiveProvider = forceMock ? 'mock' : (savedSettings.provider || (main ? 'main' : 'claude-cli'));
  const providers = createProviderEngine({
    main,
    provider: effectiveProvider,
    model: savedSettings.model || 'sonnet',
    chatModel: savedSettings.chatModel || 'haiku',
    baseUrl: savedSettings.baseUrl,
    apiKeys: savedSettings.apiKeys,
    forceMock: Boolean(forceMock),
    workDir,
  });

  if (!forceMock && savedSettings.provider && savedSettings.provider !== 'mock') {
    await providers.reconfigure({ ...savedSettings, forceMock: false });
  } else {
    await providers.checkStatus();
  }

  function assertRosterAgent(id, activeOnly = false) {
    const clean = String(id || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(clean)) {
      throw makeHttpError(400, 'Yanlış agent identifikatoru');
    }
    const found = activeOnly ? roster.getAgent(clean) : roster.getAnyAgent(clean);
    if (!found) {
      throw makeHttpError(404, `Agent tapılmadı: ${clean}`);
    }
    return found;
  }

  async function readLessonsForPrompt(agentId, wsId) {
    if (typeof memory?.lessons === 'function') {
      return Promise.resolve(memory.lessons(agentId, 5, wsId)).catch(() => []);
    }
    if (typeof memory?.list === 'function') {
      return Promise.resolve(memory.list(agentId))
        .then(items => (Array.isArray(items) ? items.filter(x => x?.kind === 'ders').slice(-5) : []))
        .catch(() => []);
    }
    return [];
  }

  async function readSharedForPrompt(wsId) {
    if (typeof memory?.recentShared === 'function') {
      return Promise.resolve(memory.recentShared(5, wsId)).catch(() => []);
    }
    if (typeof memory?.recent === 'function') {
      return Promise.resolve(memory.recent(SHARED_MEMORY_ID, 5)).catch(() => []);
    }
    return [];
  }

  async function buildSystemPrompt(agent, ctx = {}) {
    const ws = (ctx.workspaceId ? store.getWorkspace(ctx.workspaceId) : null) || store.getActiveWorkspace();
    const wsId = ws?.id || ctx.workspaceId || 'default';
    const topic = String(ctx.topic || '').trim();
    const contextFiles = Array.isArray(ctx.contextFiles) ? ctx.contextFiles : [];

    const [recentMem, recalledMem, lessonMem, sharedMem, ctxFilesRes, skillSel, computerHits, dash] = await Promise.all([
      typeof memory?.recent === 'function'
        ? Promise.resolve(memory.recent(agent.id, 6, { workspaceId: wsId })).catch(() => [])
        : Promise.resolve([]),
      topic && typeof memory?.recall === 'function'
        ? Promise.resolve(memory.recall(agent.id, topic, 4, { workspaceId: wsId })).catch(() => [])
        : Promise.resolve([]),
      readLessonsForPrompt(agent.id, wsId),
      readSharedForPrompt(wsId),
      contextFiles.length ? readContextFiles(resolvedOutDir, contextFiles) : Promise.resolve({ text: '', files: [] }),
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

    return formatSystemPrompt(
      agent,
      colleagues(),
      company,
      mem,
      kpiCtx,
      ctxFilesRes.text,
      skillsBlock,
      computerNotes,
      levelInfo,
    );
  }

  const researchEmit = (ev) => {
    emit(ev);
    if (ev?.type === 'research' && ev.phase === 'done' && ev.dashboard) {
      emit({ type: 'learning', phase: 'research', agentId: ev.agentId, dashboard: ev.dashboard });
    }
  };

  const campaignEmit = (ev) => {
    emit(ev);
    if (ev?.type === 'campaign-v2' && ev.phase === 'step-done') {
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
    } else if (ev?.type === 'campaign-v2' && ev.phase === 'resumed') {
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
    outDir: resolvedOutDir,
    emit: researchEmit,
    buildSystemPrompt,
  });

  const campaigns = createCampaignRunner({
    store,
    memory,
    providers,
    outDir: resolvedOutDir,
    emit: campaignEmit,
    buildSystemPrompt,
    byId,
    anyById,
  });

  const discussions = createDiscussionRunner({
    store,
    roster,
    learning,
    memory,
    providers,
    research,
    outDir: resolvedOutDir,
    emit: discussionEmit,
    buildSystemPrompt,
  });

  const marketplace = createMarketplace(resolvedRoot, {
    roster,
    learning,
    memory,
    dataDir: resolvedDataDir,
  });
  await marketplace.init();

  const activeResearchControllers = new Set();

  async function snapshotExtras() {
    const status = providers.getStatus();
    const activeWorkspace = store.getActiveWorkspace();
    const wsId = activeWorkspace?.id || 'default';
    const activeRoster = roster.listActive();
    const learningDashboard = await learning.getOfficeLearningDashboard(activeRoster.map(a => a.id));

    return {
      provider: status.provider,
      providerStatus: status,
      activeWorkspace,
      workspaces: store.listWorkspaces(),
      roster: activeRoster,
      alumni: roster.listAlumni(),
      settings: store.getPublicSettings(),
      learningDashboard,
      activeDiscussion: store.listDiscussions(wsId).find(d => d.status === 'running') || null,
      v2Campaign: store.getActiveCampaign(),
      v2Campaigns: store.listCampaigns(wsId),
      kanban: store.listTasks(wsId),
      kpi: store.getKpi(wsId),
      usage: store.getUsageSummary(wsId),
    };
  }

  function matchesLivingOfficeRoute(pathname, method) {
    if (pathname === '/api/settings' && (method === 'GET' || method === 'POST')) return true;
    if (pathname === '/api/workspaces' && (method === 'GET' || method === 'POST' || method === 'PUT')) return true;
    if (pathname === '/api/workspaces/active' && method === 'POST') return true;
    if (/^\/api\/workspaces\/[^/]+$/.test(pathname) && method === 'DELETE') return true;

    if (pathname === '/api/roster' && method === 'GET') return true;
    if (pathname === '/api/roster/hire' && method === 'POST') return true;
    if (/^\/api\/roster\/[^/]+\/fire$/.test(pathname) && method === 'POST') return true;

    if (pathname === '/api/marketplace' && method === 'GET') return true;
    if (pathname === '/api/marketplace/publish' && method === 'POST') return true;
    if (pathname === '/api/marketplace/hire' && method === 'POST') return true;
    if (pathname === '/api/marketplace/import' && method === 'POST') return true;
    if (pathname === '/api/marketplace/export' && method === 'GET') return true;

    if (pathname === '/api/agent/computer' && method === 'GET') return true;
    if (pathname === '/api/agent/computer/file' && (method === 'GET' || method === 'POST' || method === 'DELETE')) return true;
    if (pathname === '/api/agent/skills' && (method === 'GET' || method === 'POST' || method === 'PATCH' || method === 'DELETE')) return true;
    if (pathname === '/api/agent/dashboard' && method === 'GET') return true;
    if (pathname === '/api/learning/dashboard' && method === 'GET') return true;

    if (pathname === '/api/research' && method === 'POST') return true;

    if (pathname === '/api/discussions' && method === 'GET') return true;
    if (pathname === '/api/discussion' && method === 'POST') return true;
    if (/^\/api\/discussion\/[^/]+\/cancel$/.test(pathname) && method === 'POST') return true;
    if (pathname === '/api/consult' && method === 'POST') return true;

    if (pathname === '/api/campaign/templates' && method === 'GET') return true;
    if (pathname === '/api/v2/campaigns' && method === 'GET') return true;
    if (pathname === '/api/v2/campaign' && method === 'POST') return true;
    if (/^\/api\/v2\/campaign\/[^/]+\/(approve|revise|cancel)$/.test(pathname) && method === 'POST') return true;

    if (pathname === '/api/kpi/csv' && method === 'POST') return true;
    if (pathname === '/api/metrics' && method === 'GET') return true;

    return false;
  }

  // trustedRemote: server.mjs uzaqdan gələn sorğunu öz giriş sistemi ilə yoxlayıb (telefon/Tailscale, redaktor sessiyası).
  // Yalnız onda lokal host yoxlaması keçilir; girişsiz uzaq sorğu heç vaxt bura çatmır.
  async function handle(req, res, url, { boundPort, trustedRemote = false } = {}) {
    const parsedUrl = url instanceof URL ? url : new URL(String(url || req?.url || '/'), 'http://localhost');
    let pathname;
    try {
      pathname = safeDecodePathname(parsedUrl.pathname);
    } catch (e) {
      return json(res, Number(e?.status) || 400, { error: e?.message || 'Yanlış URL yolu' });
    }

    const method = String(req?.method || 'GET').toUpperCase();
    if (!matchesLivingOfficeRoute(pathname, method)) {
      return false;
    }

    const sec = trustedRemote === true ? { ok: true } : checkSecurity(req, boundPort);
    if (!sec.ok) {
      return json(res, sec.status, { error: sec.error });
    }
    if (trustedRemote === true && pathname === '/api/settings') {
      return json(res, 403, { error: 'Model və API ayarlarını yalnız ofisin kompüterindən dəyişmək olar' });
    }

    // LLM işi başladan sorğular main-in günlük limiti və növbəsindən keçir (dolubsa dərhal 429).
    if (method === 'POST' && startsLlmWork(pathname) && typeof main?.admit === 'function') {
      const blocked = main.admit();
      if (blocked) return json(res, Number(blocked.code || blocked.status) || 429, { error: blocked.message });
    }

    try {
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
        let active;
        try {
          active = await store.setActiveWorkspace(id);
        } catch (e) {
          return json(res, 404, { error: e.message });
        }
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
      }

      const wsDeleteMatch = pathname.match(/^\/api\/workspaces\/([^/]+)$/);
      if (wsDeleteMatch && method === 'DELETE') {
        const wsId = wsDeleteMatch[1];
        let deleted;
        try {
          deleted = await store.deleteWorkspace(wsId);
        } catch (e) {
          return json(res, 400, { error: e.message });
        }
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
      }

      // --- Roster ---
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
        const id = parsedUrl.searchParams.get('id') || '';
        const bundle = await marketplace.exportBundle(id);
        if (parsedUrl.searchParams.get('download') === '1') {
          const safeId = String(bundle.agent?.id || id || 'agent').replace(/[^a-zA-Z0-9_-]/g, '-');
          res.writeHead(200, {
            'content-type': 'application/json; charset=utf-8',
            'content-disposition': `attachment; filename="${safeId}.agent.json"`,
          });
          res.end(JSON.stringify(bundle, null, 2));
          return true;
        }
        return json(res, 200, bundle);
      }

      // --- Agent Computer, Skills & Learning ---
      if (pathname === '/api/agent/computer' && method === 'GET') {
        const id = parsedUrl.searchParams.get('id') || '';
        assertRosterAgent(id);
        const [files, dashboard] = await Promise.all([
          learning.listComputerFiles(id),
          learning.getAgentDashboard(id),
        ]);
        return json(res, 200, { files, dashboard });
      }

      if (pathname === '/api/agent/computer/file' && method === 'GET') {
        const id = parsedUrl.searchParams.get('id') || '';
        assertRosterAgent(id);
        const f = parsedUrl.searchParams.get('f') || '';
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
        const id = parsedUrl.searchParams.get('id') || '';
        assertRosterAgent(id);
        const f = parsedUrl.searchParams.get('f') || '';
        await learning.deleteComputerFile(id, f);
        const dashboard = await learning.getAgentDashboard(id);
        return json(res, 200, { ok: true, dashboard });
      }

      if (pathname === '/api/agent/skills' && method === 'GET') {
        const id = parsedUrl.searchParams.get('id') || '';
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
        const id = parsedUrl.searchParams.get('id') || '';
        assertRosterAgent(id);
        const skillId = parsedUrl.searchParams.get('skillId') || '';
        const skills = await learning.deleteSkill(id, skillId);
        return json(res, 200, { skills });
      }

      if (pathname === '/api/agent/dashboard' && method === 'GET') {
        const id = parsedUrl.searchParams.get('id') || '';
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

      // --- Research ---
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

      // --- Discussions & Consult ---
      if (pathname === '/api/discussions' && method === 'GET') {
        const wsId = parsedUrl.searchParams.get('workspaceId') || store.getActiveWorkspace()?.id || 'default';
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

      // --- Campaigns v2 ---
      if (pathname === '/api/campaign/templates' && method === 'GET') {
        return json(res, 200, { templates: campaigns.getTemplates() });
      }

      if (pathname === '/api/v2/campaigns' && method === 'GET') {
        const wsId = parsedUrl.searchParams.get('workspaceId') || store.getActiveWorkspace()?.id || 'default';
        return json(res, 200, {
          workspaceId: wsId,
          campaigns: store.listCampaigns(wsId),
          active: store.getActiveCampaign(),
        });
      }

      if (pathname === '/api/v2/campaign' && method === 'POST') {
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

      const campApproveMatch = pathname.match(/^\/api\/v2\/campaign\/([^/]+)\/approve$/);
      if (campApproveMatch && method === 'POST') {
        const body = await readOptionalJsonBody(req);
        const camp = await campaigns.approve(campApproveMatch[1], String(body.feedback || '').trim());
        return json(res, 200, { campaign: camp });
      }

      const campReviseMatch = pathname.match(/^\/api\/v2\/campaign\/([^/]+)\/revise$/);
      if (campReviseMatch && method === 'POST') {
        const body = await readJsonBody(req);
        const agentId = String(body.agentId || '').trim();
        const feedback = String(body.feedback || '').trim();
        const result = await campaigns.reviseStep(campReviseMatch[1], agentId, feedback);
        const wsId = result.campaign?.workspaceId || store.getActiveWorkspace()?.id || 'default';
        emit({ type: 'usage', workspaceId: wsId, usage: store.getUsageSummary(wsId) });
        return json(res, 200, result);
      }

      const campCancelMatch = pathname.match(/^\/api\/v2\/campaign\/([^/]+)\/cancel$/);
      if (campCancelMatch && method === 'POST') {
        await readOptionalJsonBody(req);
        const camp = await campaigns.cancel(campCancelMatch[1]);
        return json(res, 200, { campaign: camp });
      }

      // --- KPI CSV & Metrics ---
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
        emit({ type: 'kpi-v2', workspaceId: wsId, kpi: saved });
        return json(res, 200, { workspaceId: wsId, kpi: saved });
      }

      if (pathname === '/api/metrics' && method === 'GET') {
        const wsId = parsedUrl.searchParams.get('workspaceId') || store.getActiveWorkspace()?.id || 'default';
        return json(res, 200, {
          usage: store.getUsageSummary(wsId),
          kpi: store.getKpi(wsId),
        });
      }

      return false;
    } catch (e) {
      if (res.headersSent) {
        if (!res.writableEnded) res.end();
        return true;
      }
      return json(res, Number(e?.status) || 500, { error: e?.message || 'Daxili server xətası' });
    }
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

    for (const ac of activeResearchControllers) {
      try { ac.abort(new Error('Dayandırıldı')); } catch {}
    }
    activeResearchControllers.clear();

    providers.killAllActive();
  }

  return {
    store,
    roster,
    learning,
    providers,
    research,
    campaigns,
    discussions,
    marketplace,
    buildSystemPrompt,
    handle,
    stop,
    snapshotExtras,
  };
}
