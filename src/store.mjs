import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const VALID_PROVIDERS = new Set([
  'main',
  'claude-cli',
  'anthropic',
  'openai',
  'gemini',
  'custom',
  'mock',
]);

const API_KEY_PROVIDERS = ['anthropic', 'openai', 'gemini', 'custom'];

const VALID_TASK_STATUSES = new Set([
  'plan',
  'in_progress',
  'review',
  'done',
  'error',
  'cancelled',
]);

const AZ_CHAR_MAP = {
  ə: 'e', Ə: 'e',
  ı: 'i', I: 'i', İ: 'i',
  ö: 'o', Ö: 'o',
  ü: 'u', Ü: 'u',
  ş: 's', Ş: 's',
  ç: 'c', Ç: 'c',
  ğ: 'g', Ğ: 'g',
};

const WORKSPACE_CONTEXT_FIELDS = [
  ['company', 'Şirkət'],
  ['product', 'Məhsul / xidmət'],
  ['links', 'Sayt və sosial şəbəkələr'],
  ['audience', 'Hədəf auditoriya'],
  ['location', 'Şəhər / ölkə'],
  ['tone', 'Brend tonu'],
  ['forbidden', 'Qadağan olunmuş sözlər / mövzular'],
  ['channels', 'Aktiv kanallar'],
  ['budget', 'Aylıq büdcə'],
  ['notes', 'Əlavə qeydlər'],
];

const DEFAULT_KPI = Object.freeze({
  source: 'demo',
  reach: 1240000,
  ctr: 2.6,
  roas: 3.8,
  leads: 1280,
  spend: 0,
  revenue: 0,
  clicks: 0,
  summary: '',
  hist: [38, 42, 40, 45, 49, 47, 52, 55, 51, 58, 60, 57, 63, 65, 62, 68],
  updatedAt: null,
});

function slugify(input) {
  const mapped = String(input || '')
    .replace(/[əƏıIİöÖüÜşŞçÇğĞ]/g, ch => AZ_CHAR_MAP[ch] || ch)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return mapped.slice(0, 48);
}

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function cleanStr(val) {
  return val == null ? '' : String(val).trim();
}

function maskApiKey(key) {
  const s = cleanStr(key);
  if (!s) return '';
  if (s.length <= 4) return '••••';
  if (s.length <= 8) return `${s.slice(0, 1)}…${s.slice(-2)}`;
  return `${s.slice(0, 3)}…${s.slice(-4)}`;
}

function defaultSettings() {
  return {
    provider: cleanStr(process.env.PROVIDER) || 'main',
    model: cleanStr(process.env.MODEL) || 'sonnet',
    chatModel: cleanStr(process.env.CHAT_MODEL) || 'haiku',
    baseUrl: '',
    apiKeys: { anthropic: '', openai: '', gemini: '', custom: '' },
    agentModels: {},
    autoStudy: true,
    updatedAt: Date.now(),
  };
}

function normalizeAgentModels(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const agentId = cleanStr(k);
    const val = cleanStr(v);
    if (agentId && val) out[agentId] = val;
  }
  return out;
}

function normalizeSettings(raw) {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const rawProvider = cleanStr(raw.provider).toLowerCase();
  const provider = VALID_PROVIDERS.has(rawProvider) ? rawProvider : base.provider;
  const apiKeys = { ...base.apiKeys };
  if (raw.apiKeys && typeof raw.apiKeys === 'object' && !Array.isArray(raw.apiKeys)) {
    for (const k of API_KEY_PROVIDERS) {
      if (raw.apiKeys[k] !== undefined) apiKeys[k] = cleanStr(raw.apiKeys[k]);
    }
  }
  return {
    provider,
    model: cleanStr(raw.model) || base.model,
    chatModel: cleanStr(raw.chatModel) || base.chatModel,
    baseUrl: cleanStr(raw.baseUrl),
    apiKeys,
    agentModels: normalizeAgentModels(raw.agentModels),
    autoStudy: raw.autoStudy === undefined ? base.autoStudy : Boolean(raw.autoStudy),
    updatedAt: Number(raw.updatedAt) || base.updatedAt,
  };
}

function normalizeWorkspace(raw, fallbackId = 'default') {
  const now = new Date().toISOString();
  const id = slugify(raw?.id) || fallbackId;
  const company = cleanStr(raw?.company);
  const name = cleanStr(raw?.name) || company || (id === 'default' ? 'Əsas iş sahəsi' : id);
  return {
    id,
    name,
    company,
    product: cleanStr(raw?.product),
    links: cleanStr(raw?.links),
    audience: cleanStr(raw?.audience),
    location: cleanStr(raw?.location),
    tone: cleanStr(raw?.tone),
    forbidden: cleanStr(raw?.forbidden),
    channels: cleanStr(raw?.channels),
    budget: cleanStr(raw?.budget),
    notes: cleanStr(raw?.notes),
    updatedAt: cleanStr(raw?.updatedAt) || now,
  };
}

function parseCompanyMd(rawMd) {
  const stripped = String(rawMd || '').replace(/<!--[\s\S]*?-->/g, '');
  const fields = {
    company: '',
    product: '',
    links: '',
    audience: '',
    location: '',
    tone: '',
    forbidden: '',
    channels: '',
    budget: '',
    notes: '',
  };

  const extraNotes = [];
  for (const line of stripped.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^#+\s*/.test(trimmed)) continue;

    const match = trimmed.match(/^[-*]\s*([^:]+):\s*(.*)$/);
    if (!match) {
      extraNotes.push(trimmed);
      continue;
    }

    const label = match[1].trim().toLowerCase();
    const value = match[2].trim();
    if (!value) continue;

    if (label === 'ad' || label.startsWith('şirkət') || label.startsWith('sirket')) {
      fields.company = value;
    } else if (label.includes('satır') || label.includes('xidmət') || label.includes('məhsul')) {
      fields.product = value;
    } else if (label.includes('sayt') || label.includes('sosial')) {
      fields.links = value;
    } else if (label.includes('müştəri') || label.includes('auditoriya')) {
      fields.audience = value;
    } else if (label.includes('şəhər') || label.includes('ölkə')) {
      fields.location = value;
    } else if (label.startsWith('ton')) {
      fields.tone = value;
    } else if (label.includes('istifadə edilməyən') || label.includes('qadağan')) {
      fields.forbidden = value;
    } else if (label.includes('kanal')) {
      fields.channels = value;
    } else if (label.includes('büdcə') || label.includes('budce')) {
      fields.budget = value;
    } else {
      extraNotes.push(`${match[1].trim()}: ${value}`);
    }
  }

  if (extraNotes.length > 0) {
    fields.notes = extraNotes.join('\n');
  }
  return fields;
}

export function formatWorkspaceContext(ws) {
  if (!ws || typeof ws !== 'object') return '';
  const lines = [];
  for (const [key, label] of WORKSPACE_CONTEXT_FIELDS) {
    const val = cleanStr(ws[key]);
    if (val) lines.push(`${label}: ${val}`);
  }
  if (lines.length === 0) return '';
  return lines.join('\n');
}

export function createStore(root, opts = {}) {
  const dataDir = opts.dataDir || path.join(root, 'data');
  const companyMdPath = opts.companyMdPath || path.join(root, 'company.md');
  const queues = new Map();

  const filePath = name => path.join(dataDir, name);

  function enqueue(name, fn) {
    const prev = queues.get(name) || Promise.resolve();
    const next = prev.then(fn, fn);
    queues.set(name, next.catch(() => {}));
    return next;
  }

  async function writeJsonAtomic(name, payload, opts = {}) {
    const target = filePath(name);
    return enqueue(name, async () => {
      await mkdir(dataDir, { recursive: true });
      const tmp = `${target}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      const json = JSON.stringify(payload, null, 2) + '\n';
      try {
        const writeOpts = opts.mode !== undefined ? { encoding: 'utf8', mode: opts.mode } : 'utf8';
        await writeFile(tmp, json, writeOpts);
        if (opts.mode !== undefined) {
          await chmod(tmp, opts.mode);
        }
        await rename(tmp, target);
      } catch (err) {
        await unlink(tmp).catch(() => {});
        throw err;
      }
    });
  }

  async function readJsonSafe(name, fallback) {
    try {
      const raw = await readFile(filePath(name), 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  const state = {
    workspaces: { activeId: 'default', items: [] },
    tasks: [],
    campaigns: [],
    discussions: [],
    chats: {},
    metrics: { usage: [], kpiByWorkspace: {} },
    settings: defaultSettings(),
  };

  async function init() {
    await mkdir(dataDir, { recursive: true });

    const wsFileExists = existsSync(filePath('workspaces.json'));
    if (wsFileExists) {
      const loadedWs = await readJsonSafe('workspaces.json', null);
      const rawItems = Array.isArray(loadedWs?.items) ? loadedWs.items : [];
      state.workspaces.items = rawItems.map((w, idx) => normalizeWorkspace(w, idx === 0 ? 'default' : makeId('ws')));
      if (state.workspaces.items.length === 0) {
        state.workspaces.items = [normalizeWorkspace({ id: 'default', name: 'Əsas iş sahəsi' }, 'default')];
      }
      const hasActive = state.workspaces.items.some(w => w.id === loadedWs?.activeId);
      state.workspaces.activeId = hasActive ? loadedWs.activeId : state.workspaces.items[0].id;
    } else {
      let migrated = {};
      try {
        if (existsSync(companyMdPath)) {
          const md = await readFile(companyMdPath, 'utf8');
          migrated = parseCompanyMd(md);
        }
      } catch {
        migrated = {};
      }
      const defaultWs = normalizeWorkspace({
        id: 'default',
        name: migrated.company || 'Əsas iş sahəsi',
        ...migrated,
      }, 'default');
      state.workspaces = { activeId: 'default', items: [defaultWs] };
      await writeJsonAtomic('workspaces.json', state.workspaces);
    }

    const loadedTasks = await readJsonSafe('tasks.json', []);
    state.tasks = Array.isArray(loadedTasks) ? loadedTasks.slice(0, 200) : [];

    const loadedCampaigns = await readJsonSafe('campaigns.json', []);
    state.campaigns = Array.isArray(loadedCampaigns) ? loadedCampaigns.slice(0, 50) : [];

    let campaignsChanged = false;
    const bootNow = new Date().toISOString();
    for (const camp of state.campaigns) {
      if (camp && (camp.status === 'running' || camp.status === 'waiting_approval')) {
        camp.status = 'cancelled';
        camp.error = 'Server yenidən başladıldı';
        camp.updatedAt = bootNow;
        campaignsChanged = true;
      }
    }
    if (campaignsChanged) {
      await writeJsonAtomic('campaigns.json', state.campaigns);
    }

    const loadedChats = await readJsonSafe('chats.json', {});
    state.chats = loadedChats && !Array.isArray(loadedChats) ? loadedChats : {};

    const loadedMetrics = await readJsonSafe('metrics.json', null);
    state.metrics = {
      usage: Array.isArray(loadedMetrics?.usage) ? loadedMetrics.usage : [],
      kpiByWorkspace:
        loadedMetrics?.kpiByWorkspace && typeof loadedMetrics.kpiByWorkspace === 'object' && !Array.isArray(loadedMetrics.kpiByWorkspace)
          ? loadedMetrics.kpiByWorkspace
          : {},
    };

    const loadedDiscussions = await readJsonSafe('discussions.json', []);
    state.discussions = Array.isArray(loadedDiscussions) ? loadedDiscussions.slice(0, 40) : [];
    let discussionsChanged = false;
    for (const disc of state.discussions) {
      if (disc && disc.status === 'running') {
        disc.status = 'cancelled';
        disc.error = 'Server yenidən başladıldı';
        disc.updatedAt = bootNow;
        discussionsChanged = true;
      }
    }
    if (discussionsChanged) {
      await writeJsonAtomic('discussions.json', state.discussions);
    }

    const loadedSettings = await readJsonSafe('settings.json', null);
    state.settings = normalizeSettings(loadedSettings);
    // Rəhbər «Avto-öyrənmə»ni özü saxlayıbsa, yenidən başladanda bu seçim qorunur (bax living-office.mjs).
    state.savedAutoStudy = loadedSettings && typeof loadedSettings.autoStudy === 'boolean' ? loadedSettings.autoStudy : null;
  }

  // --- Workspaces ---

  function listWorkspaces() {
    return state.workspaces.items.map(w => ({ ...w }));
  }

  function getWorkspace(id) {
    if (!id) return null;
    const found = state.workspaces.items.find(w => w.id === id);
    return found ? { ...found } : null;
  }

  function getActiveWorkspace() {
    const found = state.workspaces.items.find(w => w.id === state.workspaces.activeId)
      || state.workspaces.items[0];
    return found ? { ...found } : null;
  }

  async function setActiveWorkspace(id) {
    const found = state.workspaces.items.find(w => w.id === id);
    if (!found) {
      throw new Error(`İş sahəsi tapılmadı: ${id}`);
    }
    state.workspaces.activeId = found.id;
    await writeJsonAtomic('workspaces.json', state.workspaces);
    return { ...found };
  }

  async function saveWorkspace(ws) {
    if (!ws || typeof ws !== 'object') {
      throw new Error('İş sahəsi obyekti tələb olunur');
    }
    const existingIdx = ws.id ? state.workspaces.items.findIndex(w => w.id === ws.id) : -1;
    const now = new Date().toISOString();

    if (existingIdx >= 0) {
      const merged = normalizeWorkspace({
        ...state.workspaces.items[existingIdx],
        ...ws,
        id: state.workspaces.items[existingIdx].id,
        updatedAt: now,
      }, state.workspaces.items[existingIdx].id);
      state.workspaces.items[existingIdx] = merged;
      await writeJsonAtomic('workspaces.json', state.workspaces);
      return { ...merged };
    }

    let baseSlug = slugify(ws.id || ws.name || ws.company) || `ws-${Date.now().toString(36)}`;
    let uniqueId = baseSlug;
    let suffix = 2;
    while (state.workspaces.items.some(w => w.id === uniqueId)) {
      uniqueId = `${baseSlug}-${suffix++}`;
    }

    const created = normalizeWorkspace({
      ...ws,
      id: uniqueId,
      updatedAt: now,
    }, uniqueId);
    state.workspaces.items.push(created);
    await writeJsonAtomic('workspaces.json', state.workspaces);
    return { ...created };
  }

  async function deleteWorkspace(id) {
    if (state.workspaces.items.length <= 1) {
      throw new Error('Sonuncu iş sahəsini silmək olmaz');
    }
    const idx = state.workspaces.items.findIndex(w => w.id === id);
    if (idx < 0) return false;

    state.workspaces.items.splice(idx, 1);
    if (state.workspaces.activeId === id) {
      state.workspaces.activeId = state.workspaces.items[0].id;
    }
    await writeJsonAtomic('workspaces.json', state.workspaces);
    return { deleted: true, activeId: state.workspaces.activeId };
  }

  // --- Tasks (Kanban) ---

  function listTasks(workspaceId) {
    const items = workspaceId
      ? state.tasks.filter(t => t.workspaceId === workspaceId)
      : state.tasks;
    return items.map(t => ({ ...t }));
  }

  function getTask(id) {
    if (!id) return null;
    const found = state.tasks.find(t => t.id === id);
    return found ? { ...found } : null;
  }

  async function createTask(task) {
    const now = new Date().toISOString();
    const status = VALID_TASK_STATUSES.has(task?.status) ? task.status : 'plan';
    const created = {
      id: cleanStr(task?.id) || makeId('task'),
      workspaceId: cleanStr(task?.workspaceId) || state.workspaces.activeId || 'default',
      agentId: cleanStr(task?.agentId),
      title: cleanStr(task?.title),
      brief: cleanStr(task?.brief),
      status,
      outputFile: task?.outputFile ?? null,
      contextFiles: Array.isArray(task?.contextFiles) ? [...task.contextFiles] : [],
      revisions: Array.isArray(task?.revisions) ? [...task.revisions] : [],
      usage: task?.usage ?? null,
      error: task?.error ?? null,
      createdAt: cleanStr(task?.createdAt) || now,
      updatedAt: cleanStr(task?.updatedAt) || now,
    };

    state.tasks.unshift(created);
    if (state.tasks.length > 200) {
      state.tasks = state.tasks.slice(0, 200);
    }
    await writeJsonAtomic('tasks.json', state.tasks);
    return { ...created };
  }

  async function updateTask(id, patch) {
    const idx = state.tasks.findIndex(t => t.id === id);
    if (idx < 0) return null;

    const current = state.tasks[idx];
    const nextPatch = { ...patch };
    delete nextPatch.id;
    delete nextPatch.createdAt;
    if (nextPatch.status !== undefined && !VALID_TASK_STATUSES.has(nextPatch.status)) {
      delete nextPatch.status;
    }

    const updated = {
      ...current,
      ...nextPatch,
      updatedAt: new Date().toISOString(),
    };
    state.tasks[idx] = updated;
    await writeJsonAtomic('tasks.json', state.tasks);
    return { ...updated };
  }

  // --- Campaigns ---

  function listCampaigns(workspaceId) {
    const items = workspaceId
      ? state.campaigns.filter(c => c.workspaceId === workspaceId)
      : state.campaigns;
    return items.map(c => ({ ...c }));
  }

  function getCampaign(id) {
    if (!id) return null;
    const found = state.campaigns.find(c => c.id === id);
    return found ? { ...found } : null;
  }

  function getActiveCampaign() {
    const found = state.campaigns.find(
      c => c && (c.status === 'running' || c.status === 'waiting_approval')
    );
    return found ? { ...found } : null;
  }

  async function saveCampaign(camp) {
    if (!camp || typeof camp !== 'object') {
      throw new Error('Kampaniya obyekti tələb olunur');
    }
    const now = new Date().toISOString();
    const existingIdx = camp.id ? state.campaigns.findIndex(c => c.id === camp.id) : -1;

    if (existingIdx >= 0) {
      const updated = {
        ...state.campaigns[existingIdx],
        ...camp,
        id: state.campaigns[existingIdx].id,
        updatedAt: now,
      };
      state.campaigns[existingIdx] = updated;
      await writeJsonAtomic('campaigns.json', state.campaigns);
      return { ...updated };
    }

    const created = {
      ...camp,
      id: cleanStr(camp.id) || makeId('camp'),
      workspaceId: cleanStr(camp.workspaceId) || state.workspaces.activeId || 'default',
      createdAt: cleanStr(camp.createdAt) || now,
      updatedAt: now,
    };
    state.campaigns.unshift(created);
    if (state.campaigns.length > 50) {
      state.campaigns = state.campaigns.slice(0, 50);
    }
    await writeJsonAtomic('campaigns.json', state.campaigns);
    return { ...created };
  }

  // --- Chats ---

  function getChat(workspaceId, agentId) {
    const wsId = cleanStr(workspaceId) || state.workspaces.activeId || 'default';
    const aId = cleanStr(agentId);
    if (!aId) return [];
    const list = state.chats?.[wsId]?.[aId];
    return Array.isArray(list) ? list.map(m => ({ ...m })) : [];
  }

  async function appendChat(workspaceId, agentId, msg) {
    const wsId = cleanStr(workspaceId) || state.workspaces.activeId || 'default';
    const aId = cleanStr(agentId);
    if (!aId) throw new Error('Agent ID tələb olunur');

    if (!state.chats[wsId] || typeof state.chats[wsId] !== 'object') {
      state.chats[wsId] = {};
    }
    if (!Array.isArray(state.chats[wsId][aId])) {
      state.chats[wsId][aId] = [];
    }

    const entry = {
      ...(msg && typeof msg === 'object' ? msg : { text: String(msg ?? '') }),
      t: msg?.t || Date.now(),
    };
    state.chats[wsId][aId].push(entry);
    if (state.chats[wsId][aId].length > 60) {
      state.chats[wsId][aId] = state.chats[wsId][aId].slice(-60);
    }
    await writeJsonAtomic('chats.json', state.chats);
    return { ...entry };
  }

  async function clearChat(workspaceId, agentId) {
    const wsId = cleanStr(workspaceId) || state.workspaces.activeId || 'default';
    const aId = cleanStr(agentId);
    if (!aId) return;
    if (state.chats[wsId] && aId in state.chats[wsId]) {
      delete state.chats[wsId][aId];
      await writeJsonAtomic('chats.json', state.chats);
    }
  }

  // --- Metrics & KPI ---

  async function recordUsage({
    workspaceId,
    agentId,
    kind,
    refId = null,
    model = '',
    provider = '',
    inputTokens = 0,
    outputTokens = 0,
    costUsd = 0,
  } = {}) {
    const entry = {
      t: Date.now(),
      ts: new Date().toISOString(),
      workspaceId: cleanStr(workspaceId) || state.workspaces.activeId || 'default',
      agentId: cleanStr(agentId) || 'unknown',
      kind: cleanStr(kind) || 'task',
      refId: refId ?? null,
      model: cleanStr(model),
      provider: cleanStr(provider),
      inputTokens: Math.max(0, Number(inputTokens) || 0),
      outputTokens: Math.max(0, Number(outputTokens) || 0),
      costUsd: Math.max(0, Number(costUsd) || 0),
    };
    state.metrics.usage.push(entry);
    if (state.metrics.usage.length > 2000) {
      state.metrics.usage = state.metrics.usage.slice(-2000);
    }
    await writeJsonAtomic('metrics.json', state.metrics);
    return { ...entry };
  }

  function getUsageSummary(workspaceId) {
    const filtered = workspaceId
      ? state.metrics.usage.filter(u => u.workspaceId === workspaceId)
      : state.metrics.usage;

    let totalCostUsd = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    const byAgent = {};

    for (const u of filtered) {
      const inTok = Number(u.inputTokens) || 0;
      const outTok = Number(u.outputTokens) || 0;
      const cost = Number(u.costUsd) || 0;
      totalInputTokens += inTok;
      totalOutputTokens += outTok;
      totalCostUsd += cost;

      const aId = u.agentId || 'unknown';
      if (!byAgent[aId]) {
        byAgent[aId] = { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
      }
      byAgent[aId].calls += 1;
      byAgent[aId].inputTokens += inTok;
      byAgent[aId].outputTokens += outTok;
      byAgent[aId].costUsd += cost;
    }

    for (const key of Object.keys(byAgent)) {
      byAgent[key].costUsd = Math.round(byAgent[key].costUsd * 1e6) / 1e6;
    }

    return {
      totalCostUsd: Math.round(totalCostUsd * 1e6) / 1e6,
      totalInputTokens,
      totalOutputTokens,
      calls: filtered.length,
      byAgent,
      recent: filtered.slice(-20).reverse().map(u => ({ ...u })),
    };
  }

  function getKpi(workspaceId) {
    const wsId = cleanStr(workspaceId) || state.workspaces.activeId || 'default';
    const stored = state.metrics.kpiByWorkspace?.[wsId];
    if (!stored || typeof stored !== 'object') {
      return { ...DEFAULT_KPI, hist: [...DEFAULT_KPI.hist] };
    }
    return {
      ...DEFAULT_KPI,
      ...stored,
      hist: Array.isArray(stored.hist) && stored.hist.length ? [...stored.hist] : [...DEFAULT_KPI.hist],
    };
  }

  async function setKpi(workspaceId, kpiObj) {
    const wsId = cleanStr(workspaceId) || state.workspaces.activeId || 'default';
    const next = {
      source: cleanStr(kpiObj?.source) || 'manual',
      reach: Number(kpiObj?.reach) || 0,
      ctr: Number(kpiObj?.ctr) || 0,
      roas: Number(kpiObj?.roas) || 0,
      leads: Number(kpiObj?.leads) || 0,
      spend: Number(kpiObj?.spend) || 0,
      revenue: Number(kpiObj?.revenue) || 0,
      clicks: Number(kpiObj?.clicks) || 0,
      summary: cleanStr(kpiObj?.summary),
      hist: Array.isArray(kpiObj?.hist) && kpiObj.hist.length
        ? kpiObj.hist.map(n => Number(n) || 0)
        : [...DEFAULT_KPI.hist],
      updatedAt: cleanStr(kpiObj?.updatedAt) || new Date().toISOString(),
    };
    if (kpiObj?.rows !== undefined) {
      next.rows = Number(kpiObj.rows) || 0;
    }
    state.metrics.kpiByWorkspace[wsId] = next;
    await writeJsonAtomic('metrics.json', state.metrics);
    return { ...next, hist: [...next.hist] };
  }

  // --- Discussions ---

  function listDiscussions(workspaceId) {
    const items = workspaceId
      ? state.discussions.filter(d => d.workspaceId === workspaceId)
      : state.discussions;
    return items.map(d => ({ ...d }));
  }

  function getDiscussion(id) {
    if (!id) return null;
    const found = state.discussions.find(d => d.id === id);
    return found ? { ...found } : null;
  }

  async function saveDiscussion(disc) {
    if (!disc || typeof disc !== 'object') {
      throw new Error('Müzakirə obyekti tələb olunur');
    }
    const now = new Date().toISOString();
    const existingIdx = disc.id ? state.discussions.findIndex(d => d.id === disc.id) : -1;

    if (existingIdx >= 0) {
      const updated = {
        ...state.discussions[existingIdx],
        ...disc,
        id: state.discussions[existingIdx].id,
        updatedAt: now,
      };
      state.discussions[existingIdx] = updated;
      await writeJsonAtomic('discussions.json', state.discussions);
      return { ...updated };
    }

    const created = {
      ...disc,
      id: cleanStr(disc.id) || makeId('disc'),
      workspaceId: cleanStr(disc.workspaceId) || state.workspaces.activeId || 'default',
      createdAt: cleanStr(disc.createdAt) || now,
      updatedAt: now,
    };
    state.discussions.unshift(created);
    if (state.discussions.length > 40) {
      state.discussions = state.discussions.slice(0, 40);
    }
    await writeJsonAtomic('discussions.json', state.discussions);
    return { ...created };
  }

  // --- Settings ---

  function getSettings() {
    const s = state.settings;
    return {
      ...s,
      apiKeys: { ...s.apiKeys },
      agentModels: { ...s.agentModels },
    };
  }

  function getPublicSettings() {
    const s = state.settings;
    return {
      provider: s.provider,
      model: s.model,
      chatModel: s.chatModel,
      baseUrl: s.baseUrl,
      agentModels: { ...s.agentModels },
      autoStudy: s.autoStudy,
      updatedAt: s.updatedAt,
      hasAnthropicKey: Boolean(s.apiKeys.anthropic),
      hasOpenaiKey: Boolean(s.apiKeys.openai),
      hasGeminiKey: Boolean(s.apiKeys.gemini),
      hasCustomKey: Boolean(s.apiKeys.custom),
      maskedKeys: {
        anthropic: maskApiKey(s.apiKeys.anthropic),
        openai: maskApiKey(s.apiKeys.openai),
        gemini: maskApiKey(s.apiKeys.gemini),
        custom: maskApiKey(s.apiKeys.custom),
      },
    };
  }

  async function saveSettings(patch = {}) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new Error('Ayarlar obyekti tələb olunur');
    }
    const cur = state.settings;
    const next = {
      provider: cur.provider,
      model: cur.model,
      chatModel: cur.chatModel,
      baseUrl: cur.baseUrl,
      apiKeys: { ...cur.apiKeys },
      agentModels: { ...cur.agentModels },
      autoStudy: cur.autoStudy,
      updatedAt: Date.now(),
    };

    if (patch.provider !== undefined) {
      const p = cleanStr(patch.provider).toLowerCase();
      if (!VALID_PROVIDERS.has(p)) {
        throw new Error(`Dəstəklənməyən provayder: ${patch.provider}`);
      }
      next.provider = p;
    }
    if (patch.model !== undefined) {
      const m = cleanStr(patch.model);
      if (m) next.model = m;
    }
    if (patch.chatModel !== undefined) {
      const cm = cleanStr(patch.chatModel);
      if (cm) next.chatModel = cm;
    }
    if (patch.baseUrl !== undefined) {
      const urlStr = cleanStr(patch.baseUrl);
      if (urlStr) {
        let parsed;
        try {
          parsed = new URL(urlStr);
        } catch {
          throw new Error('Yanlış baseUrl formatı');
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new Error('baseUrl yalnız http:// və ya https:// olmalıdır');
        }
        next.baseUrl = urlStr.replace(/\/+$/, '');
      } else {
        next.baseUrl = '';
      }
    }
    if (patch.autoStudy !== undefined) {
      next.autoStudy = Boolean(patch.autoStudy);
    }
    if (patch.agentModels !== undefined) {
      next.agentModels = normalizeAgentModels(patch.agentModels);
    }

    if (Array.isArray(patch.clearKeys)) {
      for (const rawKey of patch.clearKeys) {
        const k = cleanStr(rawKey).toLowerCase();
        if (API_KEY_PROVIDERS.includes(k)) {
          next.apiKeys[k] = '';
        }
      }
    }
    if (patch.apiKeys && typeof patch.apiKeys === 'object' && !Array.isArray(patch.apiKeys)) {
      for (const k of API_KEY_PROVIDERS) {
        const val = cleanStr(patch.apiKeys[k]);
        if (val) {
          next.apiKeys[k] = val;
        }
      }
    }

    state.settings = next;
    await writeJsonAtomic('settings.json', state.settings, { mode: 0o600 });
    return getPublicSettings();
  }

  return {
    dataDir,
    init,
    listWorkspaces,
    getWorkspace,
    getActiveWorkspace,
    setActiveWorkspace,
    saveWorkspace,
    deleteWorkspace,
    formatWorkspaceContext,
    listTasks,
    getTask,
    createTask,
    updateTask,
    listCampaigns,
    getCampaign,
    getActiveCampaign,
    saveCampaign,
    listDiscussions,
    getDiscussion,
    saveDiscussion,
    getSettings,
    getSavedAutoStudy: () => state.savedAutoStudy ?? null,
    getPublicSettings,
    saveSettings,
    getChat,
    appendChat,
    clearChat,
    recordUsage,
    getUsageSummary,
    getKpi,
    setKpi,
  };
}
