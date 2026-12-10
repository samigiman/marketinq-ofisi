// Səhifə ilə körpü server arasında əlaqə: SSE hadisələri, REST sorğuları və nəticə pəncərəsi.
import { renderMarkdown, escapeHtml } from './js/markdown.js';

const listeners = {};

const DEFAULT_USAGE = () => ({
  totalCostUsd: 0,
  totalInputTokens: 0,
  totalOutputTokens: 0,
  calls: 0,
  byAgent: {},
  recent: [],
});

export const live = {
  mode: 'offline',          // offline | mock | live
  detail: '',
  provider: '',
  model: '',
  chatModel: '',
  ruflo: false,
  rufloError: '',
  activeWorkspace: null,
  workspaces: [],
  jobs: new Map(),          // jobId → { id, jobId, taskId, agentId, text, chars, tail, status, done, error, output, file }
  camp: null,               // Aktiv və ya son kampaniya vəziyyəti
  kanban: [],               // Serverdən gələn tapşırıqlar siyahısı
  kpi: null,                // Serverdən gələn KPI məlumatları
  usage: DEFAULT_USAGE(),
  roster: { active: [], alumni: [] },
  settings: null,
  learningDashboard: null,
  activeDiscussion: null,
  get on() { return this.mode !== 'offline'; },
  sub(type, fn) {
    (listeners[type] ||= []).push(fn);
    return () => {
      const arr = listeners[type];
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    };
  },
};

const fire = (type, ev) => {
  for (const fn of listeners[type] || []) {
    try { fn(ev); } catch (e) { console.error(e); }
  }
};

const PROVIDER_LABELS = {
  'claude-cli': 'Claude CLI',
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  gemini: 'Gemini',
  custom: 'Custom API',
  mock: 'Demo',
};

const badge = () => document.getElementById('liveBadge');

function paintBadge() {
  const b = badge();
  if (!b) return;
  const map = {
    live: ['🟢', 'Canlı'],
    mock: ['🟡', 'Demo rejim'],
    offline: ['⚪', 'Simulyasiya'],
  };
  const [dot, label] = map[live.mode] || map.offline;
  const prov = live.mode !== 'offline' && live.provider
    ? ` <span class="badge-prov">· ${escapeHtml(PROVIDER_LABELS[live.provider] || live.provider)}</span>`
    : '';
  const cost = Number(live.usage?.totalCostUsd) > 0
    ? ` <span class="badge-cost">$${Number(live.usage.totalCostUsd).toFixed(4)}</span>`
    : '';
  b.innerHTML = `${dot} <b>${label}</b>${prov}${cost}`;
  b.title = live.mode === 'offline'
    ? 'Körpü server işləmir — `node server.mjs` ilə başladın'
    : (live.detail || PROVIDER_LABELS[live.provider] || label);
}

/* ---------------- HTTP Köməkçiləri ---------------- */
async function req(url, opts = {}) {
  const method = (opts.method || 'GET').toUpperCase();
  const headers = { ...(opts.headers || {}) };
  const hasBody = opts.body !== undefined;
  if (hasBody || method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    headers['Content-Type'] = 'application/json';
  }
  const fetchOpts = {
    ...opts,
    method,
    headers,
    ...(hasBody
      ? { body: typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body) }
      : (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE'
          ? { body: '{}' }
          : {})),
  };
  const r = await fetch(url, fetchOpts);
  const text = await r.text().catch(() => '');
  let j = {};
  if (text) {
    try { j = JSON.parse(text); } catch { j = { raw: text }; }
  }
  if (!r.ok) {
    const err = new Error(j.error || `Xəta ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return j;
}

const post = (url, data = {}) => req(url, { method: 'POST', body: data });

async function reqWith404Fallback(attempts) {
  let lastErr;
  for (const fn of attempts) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (e?.status !== 404) throw e;
    }
  }
  throw lastErr;
}

/* ---------------- Kampaniya və Tapşırıq Normallaşdırması ---------------- */
function normalizeCampaign(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const steps = Array.isArray(raw.steps)
    ? raw.steps.map(s => ({
        ...s,
        chars: s?.chars ?? 0,
        tail: s?.tail ?? '',
        done: Boolean(s?.done || s?.status === 'done' || s?.status === 'completed'),
      }))
    : [];
  const waves = Array.isArray(raw.waves) ? raw.waves.map(w => ({ ...w })) : [];
  return {
    ...raw,
    id: raw.id || raw.campaignId || '',
    name: raw.name || raw.brief?.name || 'Kampaniya',
    steps,
    waves,
    file: raw.file || raw.finalFile || null,
    done: Boolean(raw.done || raw.status === 'done' || raw.status === 'completed' || raw.status === 'cancelled' || raw.status === 'error'),
  };
}

function findCampaignStep(camp, ev) {
  if (!camp || !Array.isArray(camp.steps)) return null;
  if (ev.stepKey) {
    const byKey = camp.steps.find(s => s.stepKey === ev.stepKey);
    if (byKey) return byKey;
  }
  if (ev.agentId != null && ev.wave != null) {
    const byWaveAgent = camp.steps.find(s => s.agentId === ev.agentId && s.wave === ev.wave);
    if (byWaveAgent) return byWaveAgent;
  }
  if (ev.step != null && camp.steps[ev.step]) {
    return camp.steps[ev.step];
  }
  if (ev.agentId) {
    return camp.steps.find(s => s.agentId === ev.agentId && s.status !== 'done')
      || camp.steps.find(s => s.agentId === ev.agentId)
      || null;
  }
  return null;
}

function upsertJob(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = raw.jobId || raw.id || raw.taskId;
  if (!id) return null;
  const prev = live.jobs.get(id) || {
    id,
    jobId: id,
    taskId: raw.taskId || id,
    agentId: raw.agentId || '',
    text: raw.text || raw.title || '',
    chars: 0,
    tail: '',
    status: raw.status || 'running',
    done: false,
    output: '',
    file: null,
    error: null,
  };
  const next = {
    ...prev,
    ...raw,
    id,
    jobId: id,
    taskId: raw.taskId || prev.taskId || id,
    done: Boolean(
      raw.done ||
      raw.status === 'done' ||
      raw.status === 'completed' ||
      raw.status === 'error' ||
      raw.status === 'cancelled',
    ),
  };
  live.jobs.set(id, next);
  return next;
}

function upsertKanbanTask(task) {
  if (!task || !task.id) return;
  const idx = live.kanban.findIndex(t => t.id === task.id);
  if (idx >= 0) live.kanban[idx] = { ...live.kanban[idx], ...task };
  else live.kanban.unshift(task);
}

/* ---------------- REST API Metodları ---------------- */
live.task = async (agentId, text, opts = {}) => {
  const payload = {
    agentId,
    text,
    ...(Array.isArray(opts.contextFiles) && opts.contextFiles.length ? { contextFiles: opts.contextFiles } : {}),
    ...(opts.fromChat ? { fromChat: true } : {}),
  };
  const res = await post('/api/task', payload);
  const jobId = res.jobId || res.taskId || res.id;
  if (jobId) {
    upsertJob({
      jobId,
      taskId: res.taskId || res.task?.id || jobId,
      agentId,
      text,
      status: 'running',
      done: false,
      contextFiles: payload.contextFiles || [],
      fromChat: Boolean(opts.fromChat),
    });
  }
  if (res.task) upsertKanbanTask(res.task);
  return jobId;
};

live.cancelTask = (taskId) =>
  reqWith404Fallback([
    () => post('/api/task/cancel', { taskId, jobId: taskId }),
    () => post(`/api/tasks/${encodeURIComponent(taskId)}/cancel`, { taskId }),
  ]);

live.reviseTask = (taskId, feedback) =>
  reqWith404Fallback([
    () => post('/api/task/revise', { taskId, feedback }),
    () => post(`/api/tasks/${encodeURIComponent(taskId)}/revise`, { taskId, feedback }),
  ]);

live.updateTask = (taskId, patch) =>
  reqWith404Fallback([
    () => req('/api/tasks', { method: 'PATCH', body: { id: taskId, taskId, ...patch } }),
    () => post('/api/task/update', { id: taskId, taskId, ...patch }),
    () => req(`/api/tasks/${encodeURIComponent(taskId)}`, { method: 'PATCH', body: patch }),
  ]).then(res => {
    if (res?.task) upsertKanbanTask(res.task);
    else if (res?.id) upsertKanbanTask(res);
    return res;
  });

live.getTemplates = () => req('/api/campaign/templates');

live.campaign = (payload) => {
  const body = typeof payload === 'string'
    ? { name: payload, brief: { name: payload } }
    : payload;
  return post('/api/campaign', body);
};

live.approveCampaign = (campaignId, feedback = '') =>
  post('/api/campaign/approve', { campaignId, feedback });

live.reviseCampaignStep = (campaignId, agentId, feedback) =>
  reqWith404Fallback([
    () => post('/api/campaign/revise', { campaignId, agentId, feedback }),
    () => post('/api/campaign/revise-step', { campaignId, agentId, feedback }),
  ]).then(res => {
    if (res?.campaign) {
      live.camp = normalizeCampaign(res.campaign);
      fire('campaign', { type: 'campaign', phase: 'step-done', campaignId, agentId, camp: live.camp });
    }
    return res;
  });

live.cancelCampaign = (campaignId) =>
  post('/api/campaign/cancel', { campaignId });

live.getWorkspaces = () => req('/api/workspaces');

live.saveWorkspace = (ws) =>
  post('/api/workspaces', ws).then(res => {
    const saved = res?.workspace || res;
    if (saved?.id) {
      const idx = live.workspaces.findIndex(w => w.id === saved.id);
      if (idx >= 0) live.workspaces[idx] = saved;
      else live.workspaces.push(saved);
      if (live.activeWorkspace?.id === saved.id) live.activeWorkspace = saved;
    }
    return res;
  });

live.setActiveWorkspace = (id) =>
  reqWith404Fallback([
    () => post('/api/workspaces/active', { id, workspaceId: id }),
    () => post('/api/workspace/active', { id, workspaceId: id }),
  ]);

live.deleteWorkspace = (id) =>
  req(`/api/workspaces?id=${encodeURIComponent(id)}`, { method: 'DELETE', body: { id } });

live.uploadKpiCsv = (csv) =>
  reqWith404Fallback([
    () => post('/api/kpi/csv', { csv }),
    () => post('/api/kpi', { csv }),
  ]);

live.saveKpi = (kpi) => post('/api/kpi', kpi);

live.getChat = (agentId) => req(`/api/chat?agentId=${encodeURIComponent(agentId)}`);

live.clearChat = (agentId) =>
  reqWith404Fallback([
    () => req(`/api/chat?agentId=${encodeURIComponent(agentId)}`, { method: 'DELETE', body: { agentId } }),
    () => post('/api/chat/clear', { agentId }),
  ]);

function applySettingsResponse(res) {
  const s = res?.settings || res;
  if (s && typeof s === 'object' && ('provider' in s || 'model' in s)) {
    live.settings = { ...(live.settings || {}), ...s };
    if (s.provider !== undefined) live.provider = s.provider;
    if (s.model !== undefined) live.model = s.model;
    if (s.chatModel !== undefined) live.chatModel = s.chatModel;
  }
  if (res?.mode) live.mode = res.mode;
  if (res?.detail !== undefined) live.detail = res.detail;
  if (res?.provider !== undefined) live.provider = res.provider;
  if (res?.model !== undefined) live.model = res.model;
  if (res?.chatModel !== undefined) live.chatModel = res.chatModel;
  paintBadge();
}

function applyRosterPayload(raw) {
  if (!raw) return;
  const r = raw.roster || raw;
  if (Array.isArray(r)) {
    live.roster = { active: r, alumni: live.roster?.alumni || [] };
  } else if (r && typeof r === 'object') {
    live.roster = {
      active: Array.isArray(r.active) ? r.active : (live.roster?.active || []),
      alumni: Array.isArray(r.alumni) ? r.alumni : (live.roster?.alumni || []),
    };
  }
}

live.getSettings = () =>
  req('/api/settings').then(res => {
    applySettingsResponse(res);
    return res;
  });

live.saveSettings = (payload) =>
  post('/api/settings', payload).then(res => {
    applySettingsResponse(res);
    return res;
  });

live.recheckProvider = () =>
  post('/api/recheck', {}).then(res => {
    applySettingsResponse(res);
    return res;
  });

live.getRoster = () =>
  req('/api/roster').then(res => {
    applyRosterPayload(res);
    return res;
  });

live.hireAgent = (agentDef) =>
  post('/api/roster/hire', agentDef).then(res => {
    if (res?.roster) applyRosterPayload(res.roster);
    return res;
  });

live.fireAgent = (id, reason = '') =>
  post(`/api/roster/${encodeURIComponent(id)}/fire`, { reason }).then(res => {
    if (res?.roster) applyRosterPayload(res.roster);
    return res;
  });

live.getMarketplace = () => req('/api/marketplace');

live.publishAgent = (agentOrPayload, opts = {}) => {
  const body = typeof agentOrPayload === 'string'
    ? { agentId: agentOrPayload, ...opts }
    : (agentOrPayload || {});
  return post('/api/marketplace/publish', body);
};

live.hireMarketplace = (listingId) =>
  post('/api/marketplace/hire', typeof listingId === 'string' ? { listingId } : listingId).then(res => {
    if (res?.roster) applyRosterPayload(res.roster);
    return res;
  });

live.importAgentBundle = (bundle, autoHire = true) => {
  const body = bundle && typeof bundle === 'object' && 'bundle' in bundle
    ? bundle
    : { bundle, autoHire };
  return post('/api/marketplace/import', body).then(res => {
    if (res?.roster) applyRosterPayload(res.roster);
    return res;
  });
};

live.exportAgentBundle = (id) => req(`/api/marketplace/export?id=${encodeURIComponent(id)}`);

live.getComputer = (id) => req(`/api/agent/computer?id=${encodeURIComponent(id)}`);

live.readComputerFile = (id, path) =>
  req(`/api/agent/computer/file?id=${encodeURIComponent(id)}&f=${encodeURIComponent(path)}`);

live.writeComputerFile = (agentId, path, content) => {
  const body = typeof agentId === 'object' ? agentId : { agentId, path, content };
  return post('/api/agent/computer/file', body);
};

live.deleteComputerFile = (id, path) =>
  req(`/api/agent/computer/file?id=${encodeURIComponent(id)}&f=${encodeURIComponent(path)}`, {
    method: 'DELETE',
  });

live.getSkills = (id) => req(`/api/agent/skills?id=${encodeURIComponent(id)}`);

live.addSkill = (agentId, skill) => {
  const body = typeof agentId === 'object' ? agentId : { agentId, ...(skill || {}) };
  return post('/api/agent/skills', body);
};

live.toggleSkill = (agentId, skillId, active) => {
  const body = typeof agentId === 'object' ? agentId : { agentId, skillId, active };
  return req('/api/agent/skills', { method: 'PATCH', body });
};

live.deleteSkill = (id, skillId) =>
  req(`/api/agent/skills?id=${encodeURIComponent(id)}&skillId=${encodeURIComponent(skillId)}`, {
    method: 'DELETE',
  });

live.getAgentDashboard = (id) => req(`/api/agent/dashboard?id=${encodeURIComponent(id)}`);

live.getLearningDashboard = () =>
  req('/api/learning/dashboard').then(res => {
    const dash = res?.dashboard || res;
    if (dash && typeof dash === 'object') live.learningDashboard = dash;
    return res;
  });

live.startResearch = (agentId, topic, urls = []) => {
  const body = typeof agentId === 'object' ? agentId : { agentId, topic, urls };
  return post('/api/research', body);
};

live.getDiscussions = () => req('/api/discussions');

live.startDiscussion = (payload) => post('/api/discussion', payload);

live.cancelDiscussion = (id) => post(`/api/discussion/${encodeURIComponent(id)}/cancel`, {});

live.consultAgent = (fromAgentId, toAgentId, question) => {
  const body = typeof fromAgentId === 'object' ? fromAgentId : { fromAgentId, toAgentId, question };
  return post('/api/consult', body);
};

/* ---------------- SSE Bağlantısı ---------------- */
function handleSnapshot(ev) {
  if (ev.mode) live.mode = ev.mode;
  if (ev.detail !== undefined) live.detail = ev.detail;
  if (ev.provider !== undefined) live.provider = ev.provider;
  if (ev.model !== undefined) live.model = ev.model;
  if (ev.chatModel !== undefined) live.chatModel = ev.chatModel;
  if (ev.ruflo !== undefined) live.ruflo = Boolean(ev.ruflo);
  if (ev.rufloError !== undefined) live.rufloError = ev.rufloError || '';

  if (Array.isArray(ev.workspaces)) live.workspaces = ev.workspaces;
  if (ev.activeWorkspace !== undefined) live.activeWorkspace = ev.activeWorkspace;

  if (ev.jobs) {
    live.jobs.clear();
    const list = Array.isArray(ev.jobs) ? ev.jobs : Object.values(ev.jobs);
    for (const j of list) upsertJob(j);
  }

  const snapCamp = ev.camp !== undefined ? ev.camp : ev.campaign;
  if (snapCamp !== undefined) {
    live.camp = normalizeCampaign(snapCamp);
  }

  if (Array.isArray(ev.kanban)) live.kanban = ev.kanban;
  else if (Array.isArray(ev.tasks)) live.kanban = ev.tasks;

  if (ev.kpi !== undefined) live.kpi = ev.kpi;
  if (ev.usage) live.usage = { ...DEFAULT_USAGE(), ...ev.usage };
  if (ev.roster !== undefined) applyRosterPayload(ev.roster);
  if (ev.settings !== undefined) applySettingsResponse(ev.settings);
  if (ev.learningDashboard !== undefined) live.learningDashboard = ev.learningDashboard;
  if (ev.activeDiscussion !== undefined) live.activeDiscussion = ev.activeDiscussion;

  paintBadge();
  fire('snapshot', ev);
}

function handleCampaignEvent(ev) {
  if (ev.phase === 'start') {
    if (ev.campaign) {
      live.camp = normalizeCampaign(ev.campaign);
    } else {
      live.camp = normalizeCampaign({
        id: ev.campaignId,
        name: ev.name || 'Kampaniya',
        status: 'running',
        currentWave: 0,
        step: 0,
        steps: [],
        waves: [],
        done: false,
      });
    }
  } else if (ev.campaign && (!live.camp || live.camp.id === (ev.campaign.id || ev.campaignId))) {
    const prevSteps = live.camp?.steps || [];
    const next = normalizeCampaign(ev.campaign);
    // Mövcud axın delta məlumatlarını itirmə
    next.steps.forEach((st, idx) => {
      const old = prevSteps.find(p => (p.stepKey && p.stepKey === st.stepKey) || (p.agentId === st.agentId && p.wave === st.wave)) || prevSteps[idx];
      if (old && st.status === 'running') {
        st.chars = st.chars || old.chars || 0;
        st.tail = st.tail || old.tail || '';
      }
    });
    live.camp = next;
  }

  const c = live.camp;
  if (!c || (ev.campaignId && c.id && c.id !== ev.campaignId)) return;

  if (ev.phase === 'wave-start') {
    c.currentWave = ev.wave ?? c.currentWave;
    c.status = 'running';
    if (c.waves[ev.wave]) c.waves[ev.wave].status = 'running';
  }

  if (ev.step != null) {
    c.step = ev.step;
    c.steps[ev.step] ||= { chars: 0, tail: '', done: false, status: 'pending' };
  }

  if (ev.phase === 'step-start') {
    const s = findCampaignStep(c, ev);
    if (s) {
      s.status = 'running';
      s.done = false;
      s.chars = 0;
      s.tail = '';
      s.revising = Boolean(ev.revising);
    }
  } else if (ev.phase === 'delta') {
    const s = findCampaignStep(c, ev);
    if (s) {
      s.status = 'running';
      s.chars = ev.chars ?? s.chars;
      s.tail = ev.tail ?? s.tail;
    }
  } else if (ev.phase === 'step-done') {
    const s = findCampaignStep(c, ev);
    if (s) {
      s.status = 'done';
      s.done = true;
      s.revising = false;
      s.revised = Boolean(ev.revised);
      if (ev.output !== undefined) s.output = ev.output;
      if (ev.file !== undefined) s.file = ev.file;
    }
  } else if (ev.phase === 'checkpoint') {
    c.status = 'waiting_approval';
    c.waitingCheckpoint = { wave: ev.wave, waveName: ev.waveName };
    if (ev.wave != null && c.waves[ev.wave]) c.waves[ev.wave].status = 'waiting_approval';
  } else if (ev.phase === 'resumed') {
    c.status = 'running';
    c.waitingCheckpoint = null;
    if (c.waves[c.currentWave]?.status === 'waiting_approval') {
      c.waves[c.currentWave].status = 'done';
    }
  } else if (ev.phase === 'done') {
    c.status = 'done';
    c.done = true;
    c.waitingCheckpoint = null;
    c.file = ev.file || c.finalFile || c.file;
    c.finalFile = c.file;
  } else if (ev.phase === 'cancelled') {
    c.status = 'cancelled';
    c.cancelled = true;
    c.done = true;
    c.waitingCheckpoint = null;
  } else if (ev.phase === 'error') {
    c.status = 'error';
    c.done = true;
    c.error = ev.error || 'Kampaniya xətası';
    c.waitingCheckpoint = null;
  }

  fire('campaign', { ...ev, camp: c });
}

live.init = async () => {
  paintBadge();
  try {
    const h = await fetch('/api/health', { cache: 'no-store' }).then(r => (r.ok ? r.json() : Promise.reject()));
    live.mode = h.mode || 'mock';
    live.detail = h.detail || '';
    live.provider = h.provider || '';
    live.model = h.model || '';
    live.chatModel = h.chatModel || '';
    live.ruflo = Boolean(h.ruflo);
    live.rufloError = h.rufloError || '';
  } catch {
    live.mode = 'offline';
    paintBadge();
    return;
  }
  paintBadge();

  const es = new EventSource('/api/events');
  es.onmessage = (m) => {
    let ev;
    try { ev = JSON.parse(m.data); } catch { return; }

    if (ev.type === 'hello') {
      live.mode = ev.mode || live.mode;
      live.detail = ev.detail ?? live.detail;
      if (ev.provider !== undefined) live.provider = ev.provider;
      if (ev.model !== undefined) live.model = ev.model;
      if (ev.chatModel !== undefined) live.chatModel = ev.chatModel;
      if (ev.ruflo !== undefined) live.ruflo = Boolean(ev.ruflo);
      if (ev.rufloError !== undefined) live.rufloError = ev.rufloError || '';
      paintBadge();
      fire('hello', ev);
      return;
    }

    if (ev.type === 'snapshot') {
      handleSnapshot(ev);
      return;
    }

    if (ev.type === 'job') {
      const j = upsertJob({
        jobId: ev.jobId || ev.taskId,
        taskId: ev.taskId || ev.task?.id || ev.jobId,
        agentId: ev.agentId,
        text: ev.text,
        ...(ev.phase === 'start' ? { status: 'running', done: false, chars: 0, tail: '' } : {}),
        ...(ev.phase === 'delta' ? { status: 'running', chars: ev.chars ?? 0, tail: ev.tail ?? '' } : {}),
        ...(ev.phase === 'done' ? { status: 'done', done: true, output: ev.output, file: ev.file } : {}),
        ...(ev.phase === 'error' ? { status: 'error', done: true, error: ev.error } : {}),
        ...(ev.phase === 'cancelled' ? { status: 'cancelled', done: true } : {}),
      });
      if (ev.task) upsertKanbanTask(ev.task);
      fire('job', { ...ev, job: j });
      return;
    }

    if (ev.type === 'campaign') {
      handleCampaignEvent(ev);
      return;
    }

    if (ev.type === 'kanban') {
      if (Array.isArray(ev.tasks)) live.kanban = ev.tasks;
      else if (Array.isArray(ev.kanban)) live.kanban = ev.kanban;
      else if (ev.task) upsertKanbanTask(ev.task);
      fire('kanban', { ...ev, tasks: live.kanban });
      return;
    }

    if (ev.type === 'kpi') {
      live.kpi = ev.kpi || ev;
      fire('kpi', live.kpi);
      return;
    }

    if (ev.type === 'usage') {
      live.usage = { ...DEFAULT_USAGE(), ...(ev.usage || ev) };
      paintBadge();
      fire('usage', live.usage);
      return;
    }

    if (ev.type === 'workspace') {
      if (Array.isArray(ev.workspaces)) live.workspaces = ev.workspaces;
      if (ev.activeWorkspace) live.activeWorkspace = ev.activeWorkspace;
      else if (ev.workspace) live.activeWorkspace = ev.workspace;
      fire('workspace', ev);
      return;
    }

    if (ev.type === 'chat') {
      fire('chat', ev);
      return;
    }

    if (ev.type === 'roster') {
      applyRosterPayload(ev.roster || ev);
      fire('roster', ev);
      return;
    }

    if (ev.type === 'discussion') {
      if (ev.discussion) {
        const prev = live.activeDiscussion;
        const next = { ...ev.discussion };
        if (prev && prev.id === next.id && prev._stream && next.status === 'running') {
          next._stream = prev._stream;
        }
        live.activeDiscussion = next;
      } else if (live.activeDiscussion && (!ev.discussionId || live.activeDiscussion.id === ev.discussionId)) {
        const d = live.activeDiscussion;
        if (ev.round != null) d.currentRound = ev.round;
        if (ev.phase === 'turn-start') {
          d.status = 'running';
          d._stream = {
            agentId: ev.agentId,
            agentName: ev.agentName,
            role: ev.role,
            round: ev.round,
            synthesizing: Boolean(ev.synthesizing),
            chars: 0,
            tail: '',
          };
        } else if (ev.phase === 'delta') {
          d._stream = {
            ...(d._stream || {}),
            agentId: ev.agentId,
            round: ev.round,
            chars: ev.chars ?? 0,
            tail: ev.tail ?? '',
          };
        } else if (ev.phase === 'turn-done') {
          d._stream = null;
          if (ev.message) {
            d.messages = Array.isArray(d.messages) ? [...d.messages] : [];
            const exists = d.messages.some(m =>
              m.round === ev.message.round && m.agentId === ev.message.agentId && m.at === ev.message.at,
            );
            if (!exists) d.messages.push(ev.message);
          }
        } else if (ev.phase === 'done') {
          d._stream = null;
          d.status = 'done';
          if (ev.file) d.proposalFile = ev.file;
        } else if (ev.phase === 'cancelled') {
          d._stream = null;
          d.status = 'cancelled';
        } else if (ev.phase === 'error') {
          d._stream = null;
          d.status = 'error';
          d.error = ev.error || 'Müzakirə xətası';
        }
      }
      fire('discussion', ev);
      return;
    }

    if (ev.type === 'research') {
      fire('research', ev);
      return;
    }

    if (ev.type === 'consult') {
      fire('consult', ev);
      return;
    }

    if (ev.type === 'learning') {
      if (ev.learningDashboard) live.learningDashboard = ev.learningDashboard;
      else if (ev.officeDashboard) live.learningDashboard = ev.officeDashboard;
      fire('learning', ev);
      return;
    }

    if (ev.type === 'settings') {
      applySettingsResponse(ev);
      fire('settings', ev);
    }
  };

  es.onerror = () => {
    if (es.readyState === 2) {
      live.mode = 'offline';
      paintBadge();
    }
  };
};

/* ---------------- Nəticə Pəncərəsi (#outModal) ---------------- */
const css = `
#outModal{position:fixed;inset:0;z-index:55;display:none;place-items:center;background:rgba(20,28,45,.42);backdrop-filter:blur(4px)}
#outModal.show{display:grid}
#outModal .box{width:min(820px,calc(100% - 32px));max-height:calc(100% - 48px);display:flex;flex-direction:column;background:#fff;border-radius:18px;box-shadow:0 24px 64px rgba(20,30,60,.34);overflow:hidden}
#outModal .hd{display:flex;gap:8px;align-items:center;padding:12px 16px;border-bottom:1px solid rgba(20,30,50,.08);background:#faf9fd}
#outModal .hd b{flex:1;font-size:14.5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#outModal .hd small{color:#6b7487;font:11px ui-monospace,Menlo,monospace;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#outModal .hd button{border:1px solid rgba(20,30,50,.1);background:#fff;border-radius:10px;padding:6px 10px;font-size:12px;font-weight:700;cursor:pointer}
#outModal .hd button:hover{background:#f3f0fa}
#outModal .bd{overflow:auto;padding:18px 24px 26px;font-size:14px;line-height:1.65;color:#1d2433}
#outModal .bd h1,#outModal .bd h2,#outModal .bd h3{margin:.9em 0 .35em;line-height:1.25;color:#151828}
#outModal .bd h1:first-child,#outModal .bd h2:first-child,#outModal .bd h3:first-child{margin-top:0}
#outModal .bd h1{font-size:20px}#outModal .bd h2{font-size:17px}#outModal .bd h3{font-size:14.5px}
#outModal .bd p{margin:.55em 0}
#outModal .bd ul,#outModal .bd ol{margin:.5em 0;padding-left:22px}
#outModal .bd li{margin:4px 0}
#outModal .bd hr{border:0;border-top:1px solid #e5e8ee;margin:14px 0}
#outModal .bd blockquote{margin:10px 0;padding:8px 14px;border-left:3px solid #8c6cf2;background:#f7f5fc;border-radius:0 10px 10px 0;color:#41475c}
#outModal .bd code{font:12.5px ui-monospace,Menlo,monospace;background:#f2eff9;padding:1px 5px;border-radius:5px;color:#4a359e}
#outModal .bd pre{background:#181b28;color:#e5e7f5;padding:12px 14px;border-radius:12px;overflow:auto;margin:10px 0}
#outModal .bd pre code{background:transparent;color:inherit;padding:0;font-size:12.5px}
#outModal .bd table{width:100%;border-collapse:collapse;margin:12px 0;font-size:13px}
#outModal .bd th,#outModal .bd td{border:1px solid #e2e5ef;padding:7px 10px;text-align:left}
#outModal .bd th{background:#f5f3fb;font-weight:800;color:#262a3b}
#outModal .bd tr:nth-child(even) td{background:#fcfbfe}
#outModal .bd a{color:#5b46d6;text-decoration:underline}
.flink{color:#3d6fb6;cursor:pointer;text-decoration:underline;white-space:nowrap}
`;
document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
document.body.insertAdjacentHTML(
  'beforeend',
  `<div id="outModal"><div class="box"><div class="hd"><b id="outT"></b><small id="outF"></small><button id="outDownload" type="button">⬇️ Yüklə</button><button id="outCopy" type="button">📋 Kopyala</button><button id="outX" type="button">✕</button></div><div class="bd" id="outB"></div></div></div>`,
);

const modal = document.getElementById('outModal');
let rawText = '';
let currentFile = '';

live.open = async (file, title = '') => {
  currentFile = String(file || '');
  document.getElementById('outT').textContent = title || currentFile;
  document.getElementById('outF').textContent = 'outputs/' + currentFile;
  document.getElementById('outB').textContent = 'Yüklənir…';
  modal.classList.add('show');
  try {
    rawText = await fetch('/api/output?f=' + encodeURIComponent(currentFile)).then(r => (r.ok ? r.text() : Promise.reject()));
    document.getElementById('outB').innerHTML = renderMarkdown(rawText);
  } catch {
    rawText = '';
    document.getElementById('outB').textContent = 'Fayl açılmadı.';
  }
};

document.getElementById('outX').onclick = () => modal.classList.remove('show');
modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('show'); };
addEventListener('keydown', (e) => { if (e.key === 'Escape') modal.classList.remove('show'); });

document.getElementById('outCopy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(rawText);
    const btn = document.getElementById('outCopy');
    btn.textContent = '✅ Kopyalandı';
    setTimeout(() => { btn.textContent = '📋 Kopyala'; }, 1500);
  } catch {}
};

document.getElementById('outDownload').onclick = () => {
  if (!rawText) return;
  const baseName = (currentFile.split('/').pop() || 'netice.md').replace(/[^\w.\-]+/g, '_');
  const fileName = baseName.endsWith('.md') ? baseName : `${baseName}.md`;
  const blob = new Blob([rawText], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// Hər yerdə [data-file] linkinə klik → nəticəni aç
document.addEventListener('click', (e) => {
  const l = e.target.closest('[data-file]');
  if (l) {
    e.preventDefault();
    live.open(l.dataset.file, l.dataset.title || '');
  }
});
