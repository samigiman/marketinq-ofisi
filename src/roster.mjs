import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DEPTS, TEAM, PERSONAS } from '../public/team.js';

const VALID_SCREENS = new Set(['dash', 'design', 'text', 'social', 'video', 'daw']);

const AZ_CHAR_MAP = {
  ə: 'e', Ə: 'e',
  ı: 'i', I: 'i', İ: 'i',
  ö: 'o', Ö: 'o',
  ü: 'u', Ü: 'u',
  ş: 's', Ş: 's',
  ç: 'c', Ç: 'c',
  ğ: 'g', Ğ: 'g',
};

function makeHttpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function slugifyId(input) {
  const mapped = String(input || '')
    .replace(/[əƏıIİöÖüÜşŞçÇğĞ]/g, ch => AZ_CHAR_MAP[ch] || ch)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return mapped.slice(0, 48);
}

function cleanStr(val) {
  return val == null ? '' : String(val).trim();
}

function cleanStringArray(arr, maxItems = 16) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map(item => cleanStr(item))
    .filter(Boolean)
    .slice(0, maxItems);
}

function normalizeLook(rawLook) {
  const look = rawLook && typeof rawLook === 'object' ? rawLook : {};
  const normalized = {
    skin: cleanStr(look.skin) || '#f1c27d',
    hair: cleanStr(look.hair) || '#2b1d14',
    style: cleanStr(look.style) || 'short',
  };
  if (cleanStr(look.acc)) normalized.acc = cleanStr(look.acc);
  if (cleanStr(look.pants)) normalized.pants = cleanStr(look.pants);
  return normalized;
}

function normalizePersona(rawPersona, fallbackId = '') {
  const base = (fallbackId && PERSONAS[fallbackId]) || {};
  const p = rawPersona && typeof rawPersona === 'object' ? rawPersona : {};
  return {
    mood: cleanStr(p.mood) || base.mood || '😊',
    vibe: cleanStr(p.vibe) || base.vibe || 'peşəkar, maraqlı və işinə sadiq mütəxəssis',
    quirk: cleanStr(p.quirk) || base.quirk || 'fikirlərini qısa qeydlərlə sistemləşdirir',
    likes: cleanStr(p.likes) || base.likes || 'səliqəli brif və yaxşı komanda işi',
  };
}

function cloneAgent(agent) {
  if (!agent || typeof agent !== 'object') return null;
  const copy = {
    ...agent,
    look: agent.look ? { ...agent.look } : undefined,
    tasks: Array.isArray(agent.tasks) ? [...agent.tasks] : [],
    skills: Array.isArray(agent.skills) ? [...agent.skills] : [],
    persona: agent.persona ? { ...agent.persona } : {},
  };
  return copy;
}

function normalizeAgentRecord(raw, { requireName = false } = {}) {
  if (!raw || typeof raw !== 'object') {
    throw makeHttpError('İşçi məlumatı obyekt olmalıdır', 400);
  }
  const name = cleanStr(raw.name);
  if (requireName && !name) {
    throw makeHttpError('İşçinin adı tələb olunur', 400);
  }

  const rawId = cleanStr(raw.id);
  const id = slugifyId(rawId || name) || `agent-${Date.now().toString(36)}`;
  const dept = DEPTS[raw.dept] ? raw.dept : 'content';
  const screen = VALID_SCREENS.has(raw.screen) ? raw.screen : 'dash';
  const role = cleanStr(raw.role) || 'Marketinq Mütəxəssisi';
  const emoji = cleanStr(raw.emoji) || '👤';
  const prop = cleanStr(raw.prop);

  const normalized = {
    id,
    name: name || id,
    role,
    dept,
    emoji,
    screen,
    ...(prop ? { prop } : {}),
    look: normalizeLook(raw.look),
    tasks: cleanStringArray(raw.tasks, 16),
    skills: cleanStringArray(raw.skills, 16),
    persona: normalizePersona(raw.persona, id),
  };

  if (raw.hiredAt) normalized.hiredAt = raw.hiredAt;
  if (raw.firedAt) normalized.firedAt = raw.firedAt;
  if (raw.reason !== undefined && cleanStr(raw.reason)) normalized.reason = cleanStr(raw.reason);
  if (raw.source) normalized.source = cleanStr(raw.source);

  return normalized;
}

function buildSeedRoster() {
  return TEAM.map(member =>
    normalizeAgentRecord({
      ...member,
      persona: PERSONAS[member.id] || {},
    }),
  );
}

/**
 * Ofis heyətinin (aktiv işçilər və məzunlar/arxiv) davamlı idarəetməsini yaradır.
 */
export function createRoster(root, opts = {}) {
  const dataDir = opts.dataDir || path.join(root, 'data');
  const rosterFile = path.join(dataDir, 'roster.json');
  let writeQueue = Promise.resolve();

  const state = {
    active: [],
    alumni: [],
  };

  function enqueueWrite(fn) {
    const next = writeQueue.then(fn, fn);
    writeQueue = next.catch(() => {});
    return next;
  }

  async function saveAtomic() {
    const payload = {
      active: state.active.map(cloneAgent),
      alumni: state.alumni.map(cloneAgent),
    };
    return enqueueWrite(async () => {
      await mkdir(dataDir, { recursive: true });
      const tmp = `${rosterFile}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      const json = JSON.stringify(payload, null, 2) + '\n';
      try {
        await writeFile(tmp, json, 'utf8');
        await rename(tmp, rosterFile);
      } catch (err) {
        await unlink(tmp).catch(() => {});
        throw err;
      }
    });
  }

  async function init() {
    await mkdir(dataDir, { recursive: true });

    if (existsSync(rosterFile)) {
      try {
        const raw = await readFile(rosterFile, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.active)) {
          state.active = parsed.active.map(a => normalizeAgentRecord(a));
          state.alumni = Array.isArray(parsed.alumni)
            ? parsed.alumni.map(a => normalizeAgentRecord(a))
            : [];
          return;
        }
      } catch {
        // Zədələnmiş fayl halında ilkin heyətdən bərpa edirik
      }
    }

    state.active = buildSeedRoster();
    state.alumni = [];
    await saveAtomic();
  }

  function listActive() {
    return state.active.map(cloneAgent);
  }

  function listAlumni() {
    return state.alumni.map(cloneAgent);
  }

  function getAgent(id) {
    const key = cleanStr(id);
    if (!key) return null;
    const found = state.active.find(a => a.id === key);
    return found ? cloneAgent(found) : null;
  }

  function getAnyAgent(id) {
    const key = cleanStr(id);
    if (!key) return null;
    const activeMatch = state.active.find(a => a.id === key);
    if (activeMatch) return cloneAgent(activeMatch);
    const alumniMatch = state.alumni.find(a => a.id === key);
    return alumniMatch ? cloneAgent(alumniMatch) : null;
  }

  async function hireAgent(agentDef) {
    const base = normalizeAgentRecord(agentDef, { requireName: true });
    const baseSlug = slugifyId(agentDef?.id || base.name) || 'agent';

    let finalId = baseSlug;
    let suffix = 2;
    while (state.active.some(a => a.id === finalId)) {
      finalId = `${baseSlug}-${suffix++}`;
    }

    // Eyni ID məzunlar siyahısındadırsa, yenidən işə qəbul zamanı oradan çıxarırıq
    state.alumni = state.alumni.filter(a => a.id !== finalId);

    const hired = {
      ...base,
      id: finalId,
      persona: normalizePersona(agentDef?.persona, finalId),
      hiredAt: Date.now(),
    };
    delete hired.firedAt;
    delete hired.reason;

    state.active.push(hired);
    await saveAtomic();
    return cloneAgent(hired);
  }

  async function fireAgent(id, reason = '') {
    const key = cleanStr(id);
    const idx = state.active.findIndex(a => a.id === key);
    if (idx < 0) {
      throw makeHttpError(`Aktiv işçi tapılmadı: ${key || id}`, 404);
    }
    if (state.active.length <= 2) {
      throw makeHttpError('Ofisdə ən azı 2 aktiv işçi qalmalıdır', 400);
    }

    const [removed] = state.active.splice(idx, 1);
    const archived = {
      ...cloneAgent(removed),
      firedAt: Date.now(),
      reason: cleanStr(reason),
    };

    state.alumni = state.alumni.filter(a => a.id !== archived.id);
    state.alumni.unshift(archived);
    await saveAtomic();
    return cloneAgent(archived);
  }

  return {
    dataDir,
    init,
    listActive,
    listAlumni,
    getAgent,
    getAnyAgent,
    hireAgent,
    fireAgent,
  };
}
