import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { resolveSafe } from './security.mjs';

const INPUT_DIM = 128;
const HIDDEN_DIM = 48;
const EMB_DIM = 24;
const OUT_DIM = 1;

const COMPUTER_FOLDERS = ['notes', 'research', 'skills', 'drafts'];
const COMPUTER_FOLDER_SET = new Set(COMPUTER_FOLDERS);
const COMPUTER_EXTS = ['.md', '.txt', '.json', '.csv'];
const MAX_COMPUTER_FILE_BYTES = 100 * 1024;
const AGENT_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

const XP_BY_KIND = Object.freeze({
  task: 15,
  research: 15,
  discussion: 15,
  approval: 25,
  revision: 20,
  study: 5,
  'auto-study': 5,
  skill: 10,
});

const AZ_CHAR_MAP = {
  ə: 'e', Ə: 'e',
  ı: 'i', I: 'i', İ: 'i',
  ö: 'o', Ö: 'o',
  ü: 'u', Ü: 'u',
  ş: 's', Ş: 's',
  ç: 'c', Ç: 'c',
  ğ: 'g', Ğ: 'g',
};

/**
 * Azərbaycan hərflərini ASCII ekvivalentlərinə normallaşdırır.
 * @param {string} str
 * @returns {string}
 */
export function normalizeAz(str) {
  return String(str || '')
    .replace(/[əƏıIİöÖüÜşŞçÇğĞ]/g, ch => AZ_CHAR_MAP[ch] || ch)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');
}

function tokenizeAz(str) {
  return normalizeAz(str)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function slugify(input) {
  return normalizeAz(input)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'bacariq';
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function fnv1a(str, seed = 2166136261) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function addHashedFeature(vec, key, weight) {
  const h = fnv1a(key);
  const idx = h & (INPUT_DIM - 1);
  const sign = (h & 0x80000000) ? -1 : 1;
  vec[idx] += sign * weight;
}

/**
 * Mətni 128 ölçülü L2-normallaşdırılmış Float32Array vektoruna çevirir
 * (Azərbaycan normallaşdırması + unigram, bigram və 3-simvollu trigram hash-ləri).
 * @param {string} text
 * @returns {Float32Array}
 */
export function featurize(text) {
  const vec = new Float32Array(INPUT_DIM);
  const clipped = String(text || '').slice(0, 4000);
  const tokens = tokenizeAz(clipped);

  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];
    addHashedFeature(vec, `u:${w}`, 1.0);

    if (i + 1 < tokens.length) {
      addHashedFeature(vec, `b:${w}_${tokens[i + 1]}`, 0.8);
    }

    const padded = w.length < 3 ? `_${w}_` : w;
    for (let j = 0; j <= padded.length - 3; j++) {
      addHashedFeature(vec, `t:${padded.slice(j, j + 3)}`, 0.45);
    }
  }

  let normSq = 0;
  for (let i = 0; i < INPUT_DIM; i++) {
    normSq += vec[i] * vec[i];
  }
  if (normSq > 1e-12) {
    const invNorm = 1 / Math.sqrt(normSq);
    for (let i = 0; i < INPUT_DIM; i++) {
      vec[i] *= invNorm;
    }
  }
  return vec;
}

/**
 * Normallaşdırılmış iki vektor arasında kosinus oxşarlığı (skalyar hasil).
 * @param {Float32Array | number[]} vecA
 * @param {Float32Array | number[]} vecB
 * @returns {number}
 */
export function cosine(vecA, vecB) {
  if (!vecA || !vecB) return 0;
  const n = Math.min(vecA.length, vecB.length);
  if (n === 0) return 0;
  let dot = 0;
  for (let i = 0; i < n; i++) {
    dot += vecA[i] * vecB[i];
  }
  return clamp(dot, -1, 1);
}

function l2Normalize(vec) {
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) normSq += vec[i] * vec[i];
  if (normSq > 1e-12) {
    const inv = 1 / Math.sqrt(normSq);
    for (let i = 0; i < vec.length; i++) vec[i] *= inv;
    return Math.sqrt(normSq);
  }
  if (vec.length > 0) vec[0] = 1;
  return 1;
}

function foldTarget128to24(x, out) {
  out.fill(0);
  for (let j = 0; j < INPUT_DIM; j++) {
    const k = j % EMB_DIM;
    const sign = ((j * 7 + 3) & 1) === 0 ? 1 : -1;
    out[k] += x[j] * sign;
  }
  l2Normalize(out);
}

function xavierArray(len, fanIn, fanOut) {
  const arr = new Float32Array(len);
  const limit = Math.sqrt(6 / (fanIn + fanOut));
  for (let i = 0; i < len; i++) {
    arr[i] = (Math.random() * 2 - 1) * limit;
  }
  return arr;
}

function createInitialWeights() {
  return {
    w1: xavierArray(HIDDEN_DIM * INPUT_DIM, INPUT_DIM, HIDDEN_DIM),
    b1: new Float32Array(HIDDEN_DIM),
    w2: xavierArray(EMB_DIM * HIDDEN_DIM, HIDDEN_DIM, EMB_DIM),
    b2: new Float32Array(EMB_DIM),
    wq: xavierArray(EMB_DIM * OUT_DIM, EMB_DIM, OUT_DIM),
    bq: new Float32Array(OUT_DIM),
  };
}

function roundArr(typedArr) {
  const out = new Array(typedArr.length);
  for (let i = 0; i < typedArr.length; i++) {
    out[i] = Math.round(typedArr[i] * 1e6) / 1e6;
  }
  return out;
}

function serializeWeights(w) {
  return {
    version: 1,
    arch: '128->48->24->1',
    dims: { in: INPUT_DIM, hidden: HIDDEN_DIM, emb: EMB_DIM, out: OUT_DIM },
    w1: roundArr(w.w1),
    b1: roundArr(w.b1),
    w2: roundArr(w.w2),
    b2: roundArr(w.b2),
    wq: roundArr(w.wq),
    bq: roundArr(w.bq),
  };
}

function parseWeights(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const checks = [
    ['w1', HIDDEN_DIM * INPUT_DIM],
    ['b1', HIDDEN_DIM],
    ['w2', EMB_DIM * HIDDEN_DIM],
    ['b2', EMB_DIM],
    ['wq', EMB_DIM],
    ['bq', OUT_DIM],
  ];
  const out = {};
  for (const [key, expectedLen] of checks) {
    const src = raw[key];
    if (!Array.isArray(src) || src.length !== expectedLen) return null;
    const arr = new Float32Array(expectedLen);
    for (let i = 0; i < expectedLen; i++) {
      const num = Number(src[i]);
      if (!Number.isFinite(num)) return null;
      arr[i] = num;
    }
    out[key] = arr;
  }
  return out;
}

function computeLevel(xp) {
  return Math.floor(Math.sqrt(Math.max(0, Number(xp) || 0) / 25)) + 1;
}

function computeNextLevelXp(level) {
  const lvl = Math.max(1, Number(level) || 1);
  return 25 * lvl * lvl;
}

function defaultProfile(agentId) {
  return {
    agentId,
    xp: 0,
    level: 1,
    epochs: 0,
    avgLoss: 0,
    lossHistory: [],
    tasksDone: 0,
    approvals: 0,
    revisions: 0,
    discussions: 0,
    researchCount: 0,
    lastStudiedAt: null,
    lastTopic: '',
    updatedAt: new Date().toISOString(),
  };
}

function normalizeProfile(raw, agentId) {
  const base = defaultProfile(agentId);
  if (!raw || typeof raw !== 'object') return base;
  const xp = Math.max(0, Math.floor(Number(raw.xp) || 0));
  const level = computeLevel(xp);
  const lossHistory = Array.isArray(raw.lossHistory)
    ? raw.lossHistory.map(Number).filter(Number.isFinite).slice(-20)
    : [];
  const avgLoss = lossHistory.length
    ? Math.round((lossHistory.reduce((a, b) => a + b, 0) / lossHistory.length) * 1e5) / 1e5
    : (Number.isFinite(Number(raw.avgLoss)) ? Number(raw.avgLoss) : 0);

  return {
    agentId,
    xp,
    level,
    epochs: Math.max(0, Math.floor(Number(raw.epochs) || 0)),
    avgLoss,
    lossHistory,
    tasksDone: Math.max(0, Math.floor(Number(raw.tasksDone) || 0)),
    approvals: Math.max(0, Math.floor(Number(raw.approvals) || 0)),
    revisions: Math.max(0, Math.floor(Number(raw.revisions) || 0)),
    discussions: Math.max(0, Math.floor(Number(raw.discussions) || 0)),
    researchCount: Math.max(0, Math.floor(Number(raw.researchCount) || 0)),
    lastStudiedAt: typeof raw.lastStudiedAt === 'string' ? raw.lastStudiedAt : null,
    lastTopic: typeof raw.lastTopic === 'string' ? raw.lastTopic : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt,
  };
}

function normalizeSkill(raw, fallbackId = null) {
  const name = String(raw?.name || '').trim();
  if (!name) return null;
  const id = slugify(raw?.id || fallbackId || name);
  const xp = clamp(Math.floor(Number(raw?.xp) || 0), 0, 100);
  const level = clamp(Math.floor(Number(raw?.level) || (Math.floor(xp / 10) + 1)), 1, 100);
  return {
    id,
    name,
    description: String(raw?.description || '').trim(),
    instructions: String(raw?.instructions || '').trim(),
    tags: Array.isArray(raw?.tags) ? raw.tags.map(t => String(t).trim()).filter(Boolean) : [],
    level,
    xp,
    active: raw?.active !== false,
    source: String(raw?.source || 'user').trim() || 'user',
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}

function makeError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/**
 * Sıfır-asılılıqlı onlayn dərin öyrənmə, bacarıq və fərdi agent kompüteri mühərriki yaradır.
 * @param {string} root
 * @param {{
 *   dataDir?: string,
 *   autoStudy?: boolean,
 *   autoStudyIntervalMs?: number,
 *   onLearningEvent?: (ev: any) => void,
 *   getActiveAgentIds?: () => string[],
 * }} [opts]
 */
export function createLearningEngine(root, opts = {}) {
  const dataDir = opts.dataDir || path.join(root, 'data');
  const agentsDir = path.join(dataDir, 'agents');
  const autoStudyIntervalMs = Math.max(1000, Number(opts.autoStudyIntervalMs) || 25000);
  const onLearningEvent = typeof opts.onLearningEvent === 'function' ? opts.onLearningEvent : null;
  const getActiveAgentIds = typeof opts.getActiveAgentIds === 'function' ? opts.getActiveAgentIds : null;

  const brains = new Map();
  const writeQueues = new Map();

  let autoStudyEnabled = Boolean(opts.autoStudy);
  let autoStudyTimer = null;
  let autoStudyRunning = false;
  let roundRobinIdx = 0;

  // Tək-axınlı V8-də sıfır-GC ön/geri yayılma buferləri
  const scratchH1 = new Float32Array(HIDDEN_DIM);
  const scratchZ2 = new Float32Array(EMB_DIM);
  const scratchEmb = new Float32Array(EMB_DIM);
  const scratchTarget = new Float32Array(EMB_DIM);
  const scratchAugEmb = new Float32Array(EMB_DIM);
  const scratchDZ2 = new Float32Array(EMB_DIM);
  const scratchDH1 = new Float32Array(HIDDEN_DIM);

  function assertAgentId(agentId) {
    const id = typeof agentId === 'object' && agentId !== null ? String(agentId.id || '') : String(agentId || '');
    if (!AGENT_ID_RE.test(id)) {
      throw makeError(400, 'Yanlış agent identifikatoru');
    }
    return id;
  }

  function agentBaseDir(agentId) {
    const id = assertAgentId(agentId);
    const resolved = resolveSafe(agentsDir, id);
    if (!resolved) throw makeError(400, 'Yanlış agent yolu');
    return resolved;
  }

  function computerBaseDir(agentId) {
    return path.join(agentBaseDir(agentId), 'computer');
  }

  function enqueueWrite(key, fn) {
    const prev = writeQueues.get(key) || Promise.resolve();
    const next = prev.then(fn, fn);
    writeQueues.set(key, next.catch(() => {}));
    return next;
  }

  async function writeTextAtomic(absTarget, text) {
    const dir = path.dirname(absTarget);
    return enqueueWrite(absTarget, async () => {
      await mkdir(dir, { recursive: true });
      const tmp = `${absTarget}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      try {
        await writeFile(tmp, text, 'utf8');
        await rename(tmp, absTarget);
      } catch (err) {
        await unlink(tmp).catch(() => {});
        throw err;
      }
    });
  }

  async function writeJsonAtomic(absTarget, payload, pretty = false) {
    const body = pretty ? (JSON.stringify(payload, null, 2) + '\n') : JSON.stringify(payload);
    return writeTextAtomic(absTarget, body);
  }

  async function readJsonSafe(absPath, fallback) {
    try {
      const raw = await readFile(absPath, 'utf8');
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function validateComputerRelPath(agentId, relPath) {
    const compDir = computerBaseDir(agentId);
    if (typeof relPath !== 'string' || !relPath || relPath.includes('\0') || relPath.includes('\\')) {
      throw makeError(400, 'Yanlış kompüter fayl yolu');
    }
    const parts = relPath.split('/');
    if (parts.length < 2 || parts.some(p => !p || p === '.' || p === '..')) {
      throw makeError(400, 'Fayl yolu icazəli qovluq daxilində olmalıdır');
    }
    if (!COMPUTER_FOLDER_SET.has(parts[0])) {
      throw makeError(400, 'Yalnız notes, research, skills və drafts qovluqlarına icazə verilir');
    }
    const abs = resolveSafe(compDir, relPath, COMPUTER_EXTS);
    if (!abs) {
      throw makeError(400, 'Yalnız .md, .txt, .json, .csv fayllarına icazə verilir');
    }
    return { compDir, abs, posixRel: parts.join('/'), folder: parts[0], name: parts[parts.length - 1] };
  }

  function forwardToBuffer(weights, x, outEmb, saveHidden = false) {
    const { w1, b1, w2, b2 } = weights;
    const h1 = saveHidden ? scratchH1 : new Float32Array(HIDDEN_DIM);
    const z2 = saveHidden ? scratchZ2 : new Float32Array(EMB_DIM);

    for (let i = 0; i < HIDDEN_DIM; i++) {
      let sum = b1[i];
      const row = i * INPUT_DIM;
      for (let j = 0; j < INPUT_DIM; j++) {
        sum += w1[row + j] * x[j];
      }
      h1[i] = sum > 0 ? sum : 0;
    }

    for (let k = 0; k < EMB_DIM; k++) {
      let sum = b2[k];
      const row = k * HIDDEN_DIM;
      for (let i = 0; i < HIDDEN_DIM; i++) {
        sum += w2[row + i] * h1[i];
      }
      z2[k] = sum;
      outEmb[k] = sum;
    }

    return l2Normalize(outEmb);
  }

  function ensureBrainSync(agentId) {
    const id = assertAgentId(agentId);
    const cached = brains.get(id);
    if (cached) return cached;

    const base = agentBaseDir(id);
    let profile = defaultProfile(id);
    let skills = [];
    let weights = null;

    try {
      const pPath = path.join(base, 'profile.json');
      if (existsSync(pPath)) profile = normalizeProfile(JSON.parse(readFileSync(pPath, 'utf8')), id);
    } catch {}
    try {
      const sPath = path.join(base, 'skills.json');
      if (existsSync(sPath)) {
        const parsed = JSON.parse(readFileSync(sPath, 'utf8'));
        if (Array.isArray(parsed)) skills = parsed.map(s => normalizeSkill(s)).filter(Boolean);
      }
    } catch {}
    try {
      const wPath = path.join(base, 'brain.weights.json');
      if (existsSync(wPath)) weights = parseWeights(JSON.parse(readFileSync(wPath, 'utf8')));
    } catch {}

    const state = {
      agentId: id,
      profile,
      skills,
      weights: weights || createInitialWeights(),
      studyCursor: 0,
    };
    brains.set(id, state);
    return state;
  }

  async function init() {
    await mkdir(agentsDir, { recursive: true });
    if (autoStudyEnabled) startAutoStudy();
    return { agentsDir, autoStudy: autoStudyEnabled };
  }

  async function ensureAgentComputer(agentDef) {
    const def = typeof agentDef === 'string' ? { id: agentDef } : (agentDef || {});
    const id = assertAgentId(def.id);
    const base = agentBaseDir(id);
    const compDir = path.join(base, 'computer');

    await Promise.all(
      COMPUTER_FOLDERS.map(sub => mkdir(path.join(compDir, sub), { recursive: true })),
    );

    const profilePath = path.join(base, 'profile.json');
    const skillsPath = path.join(base, 'skills.json');
    const weightsPath = path.join(base, 'brain.weights.json');

    let cached = brains.get(id);
    let profile = cached?.profile || null;
    let skills = cached?.skills || null;
    let weights = cached?.weights || null;

    if (!profile) {
      const loadedProfile = await readJsonSafe(profilePath, null);
      profile = normalizeProfile(loadedProfile, id);
      if (!loadedProfile) await writeJsonAtomic(profilePath, profile, true);
    }

    if (!skills) {
      const loadedSkills = await readJsonSafe(skillsPath, null);
      skills = Array.isArray(loadedSkills)
        ? loadedSkills.map(s => normalizeSkill(s)).filter(Boolean)
        : [];
      if (skills.length === 0 && Array.isArray(def.skills) && def.skills.length > 0) {
        const now = new Date().toISOString();
        const usedIds = new Set();
        skills = def.skills.map((rawName) => {
          const name = String(rawName || '').trim();
          if (!name) return null;
          let sid = slugify(name);
          while (usedIds.has(sid)) sid = `${sid}-2`;
          usedIds.add(sid);
          return {
            id: sid,
            name,
            description: `${def.role || id} üzrə əsas iş bacarığı: ${name}`,
            instructions: `${name} mövzusunda peşəkar, konkret və ölçülə bilən tövsiyələr ver.`,
            tags: def.dept ? [String(def.dept)] : ['umumi'],
            level: 1,
            xp: 0,
            active: true,
            source: 'builtin',
            updatedAt: now,
          };
        }).filter(Boolean);
        await writeJsonAtomic(skillsPath, skills, true);
      } else if (!Array.isArray(loadedSkills)) {
        await writeJsonAtomic(skillsPath, skills, true);
      }
    }

    if (!weights) {
      const loadedWeights = await readJsonSafe(weightsPath, null);
      weights = parseWeights(loadedWeights);
      if (!weights) {
        weights = createInitialWeights();
        await writeJsonAtomic(weightsPath, serializeWeights(weights), false);
      }
    }

    const notesDir = path.join(compDir, 'notes');
    const noteEntries = await readdir(notesDir).catch(() => []);
    if (noteEntries.length === 0) {
      const agentName = def.name || id;
      const agentRole = def.role || 'Marketinq mütəxəssisi';
      const skillList = (Array.isArray(def.skills) && def.skills.length ? def.skills : skills.map(s => s.name)).join(', ');
      const introBody = [
        `# ${agentName} — Fərdi İş Kompüteri`,
        '',
        `- **Vəzifə:** ${agentRole}`,
        skillList ? `- **Əsas bacarıqlar:** ${skillList}` : '',
        '',
        'Bu qovluq agentin öz qeydləri, bazar araşdırmaları, öyrəndiyi bacarıqlar və qaralamaları üçündür.',
        '',
      ].filter(Boolean).join('\n');
      await writeTextAtomic(path.join(notesDir, 'intro.md'), introBody);
    }

    cached = {
      agentId: id,
      profile,
      skills,
      weights,
      studyCursor: cached?.studyCursor || 0,
    };
    brains.set(id, cached);
    return cached;
  }

  async function walkComputerFiles(compDir) {
    const results = [];
    for (const folder of COMPUTER_FOLDERS) {
      const folderAbs = path.join(compDir, folder);
      if (!existsSync(folderAbs)) continue;

      const stack = [folderAbs];
      while (stack.length > 0) {
        const current = stack.pop();
        const entries = await readdir(current, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
          if (entry.name.startsWith('.')) continue;
          const full = path.join(current, entry.name);
          if (entry.isDirectory()) {
            stack.push(full);
            continue;
          }
          if (!entry.isFile()) continue;
          const ext = path.extname(entry.name).toLowerCase();
          if (!COMPUTER_EXTS.includes(ext)) continue;

          const st = await stat(full).catch(() => null);
          if (!st) continue;
          const rel = path.relative(compDir, full).split(path.sep).join('/');
          results.push({
            path: rel,
            folder,
            name: entry.name,
            size: st.size,
            updatedAt: st.mtime.toISOString(),
          });
        }
      }
    }
    results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.path.localeCompare(b.path));
    return results;
  }

  async function listComputerFiles(agentId) {
    const id = assertAgentId(agentId);
    const compDir = computerBaseDir(id);
    if (!existsSync(compDir)) await ensureAgentComputer({ id });
    return walkComputerFiles(compDir);
  }

  async function readComputerFile(agentId, relPath) {
    const id = assertAgentId(agentId);
    const { abs, posixRel } = validateComputerRelPath(id, relPath);
    let st;
    try {
      st = await stat(abs);
    } catch {
      throw makeError(404, 'Fayl tapılmadı');
    }
    if (!st.isFile()) throw makeError(404, 'Fayl tapılmadı');
    const content = await readFile(abs, 'utf8');
    return {
      path: posixRel,
      content,
      size: st.size,
      updatedAt: st.mtime.toISOString(),
    };
  }

  async function writeComputerFile(agentId, relPath, content) {
    const id = assertAgentId(agentId);
    await ensureAgentComputer({ id });
    const { abs, posixRel } = validateComputerRelPath(id, relPath);
    const body = String(content ?? '');
    const byteLen = Buffer.byteLength(body, 'utf8');
    if (byteLen > MAX_COMPUTER_FILE_BYTES) {
      throw makeError(400, 'Fayl ölçüsü 100KB limitini keçə bilməz');
    }

    await writeTextAtomic(abs, body);
    const st = await stat(abs);
    await trainStep(id, {
      text: body.slice(0, 2000),
      topic: posixRel,
      reward: 0.9,
      kind: 'study',
    });
    const dashboard = await getAgentDashboard(id);
    return {
      path: posixRel,
      size: st.size,
      updatedAt: st.mtime.toISOString(),
      dashboard,
    };
  }

  async function deleteComputerFile(agentId, relPath) {
    const id = assertAgentId(agentId);
    const { abs, posixRel } = validateComputerRelPath(id, relPath);
    try {
      await unlink(abs);
    } catch (err) {
      if (err?.code === 'ENOENT') throw makeError(404, 'Fayl tapılmadı');
      throw err;
    }
    return { deleted: true, path: posixRel };
  }

  async function searchComputer(agentId, query, k = 3) {
    const id = assertAgentId(agentId);
    await ensureAgentComputer({ id });
    const files = await listComputerFiles(id);
    const limit = Math.max(1, Math.min(20, Number(k) || 3));
    if (files.length === 0) return [];

    const qText = String(query || '').trim();
    const qTokens = [...new Set(tokenizeAz(qText))];
    const qEmb = embed(id, qText);

    const scored = [];
    for (const f of files) {
      const fileData = await readComputerFile(id, f.path).catch(() => null);
      if (!fileData) continue;
      const snippetRaw = fileData.content.slice(0, 1200);
      const fEmb = embed(id, `${f.path}\n${snippetRaw}`);
      const cos = Math.max(0, cosine(qEmb, fEmb));

      let overlap = 0;
      if (qTokens.length > 0) {
        const fTokens = tokenizeAz(`${f.path} ${snippetRaw}`);
        const fSet = new Set(fTokens);
        let hits = 0;
        for (const qt of qTokens) {
          if (fSet.has(qt) || (qt.length >= 4 && fTokens.some(ft => ft.startsWith(qt) || qt.startsWith(ft)))) {
            hits += 1;
          }
        }
        overlap = hits / qTokens.length;
      }

      const score = Math.round((0.55 * cos + 0.45 * overlap) * 10000) / 10000;
      const cleanSnippet = fileData.content.replace(/\s+/g, ' ').trim().slice(0, 220);
      scored.push({
        path: f.path,
        snippet: cleanSnippet,
        score,
      });
    }

    scored.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
    return scored.slice(0, limit);
  }

  async function listSkills(agentId) {
    const id = assertAgentId(agentId);
    const state = await ensureAgentComputer({ id });
    return state.skills.map(s => ({ ...s, tags: [...s.tags] }));
  }

  async function saveSkills(agentId, skills) {
    const base = agentBaseDir(agentId);
    await writeJsonAtomic(path.join(base, 'skills.json'), skills, true);
  }

  async function addSkill(agentId, { name, description = '', instructions = '', tags = [], source = 'user' } = {}) {
    const id = assertAgentId(agentId);
    const cleanName = String(name || '').trim();
    if (!cleanName) throw makeError(400, 'Bacarıq adı tələb olunur');
    if (cleanName.length > 80) throw makeError(400, 'Bacarıq adı çox uzundur');

    const state = await ensureAgentComputer({ id });
    const existingIds = new Set(state.skills.map(s => s.id));
    const baseSlug = slugify(cleanName);
    let skillId = baseSlug;
    let suffix = 2;
    while (existingIds.has(skillId)) {
      skillId = `${baseSlug.slice(0, 42)}-${suffix++}`;
    }

    const skill = normalizeSkill({
      id: skillId,
      name: cleanName,
      description,
      instructions,
      tags,
      level: 1,
      xp: 0,
      active: true,
      source,
      updatedAt: new Date().toISOString(),
    }, skillId);

    state.skills.push(skill);
    await saveSkills(id, state.skills);

    const md = [
      `# Bacarıq: ${skill.name}`,
      '',
      skill.description ? `**Təsvir:** ${skill.description}` : '',
      skill.tags.length ? `**Teqlər:** ${skill.tags.join(', ')}` : '',
      `**Mənbə:** ${skill.source}`,
      '',
      skill.instructions ? `## Təlimatlar\n\n${skill.instructions}` : '',
      '',
    ].filter(Boolean).join('\n');
    await writeTextAtomic(path.join(computerBaseDir(id), 'skills', `${skill.id}.md`), md);

    const trainText = [skill.name, skill.description, skill.instructions, ...skill.tags].filter(Boolean).join('\n');
    await trainStep(id, {
      text: trainText,
      topic: skill.name,
      skillNames: [skill.name],
      reward: 1,
      kind: 'skill',
    });

    const dashboard = await getAgentDashboard(id);
    return { skill: { ...skill, tags: [...skill.tags] }, dashboard };
  }

  async function toggleSkill(agentId, skillId, active) {
    const id = assertAgentId(agentId);
    const state = await ensureAgentComputer({ id });
    const target = state.skills.find(s => s.id === String(skillId || ''));
    if (!target) throw makeError(404, 'Bacarıq tapılmadı');
    target.active = Boolean(active);
    target.updatedAt = new Date().toISOString();
    await saveSkills(id, state.skills);
    return listSkills(id);
  }

  async function deleteSkill(agentId, skillId) {
    const id = assertAgentId(agentId);
    const state = await ensureAgentComputer({ id });
    const sid = String(skillId || '');
    const idx = state.skills.findIndex(s => s.id === sid);
    if (idx < 0) throw makeError(404, 'Bacarıq tapılmadı');
    state.skills.splice(idx, 1);
    await saveSkills(id, state.skills);

    const mdPath = resolveSafe(computerBaseDir(id), `skills/${sid}.md`, ['.md']);
    if (mdPath) await unlink(mdPath).catch(() => {});

    return listSkills(id);
  }

  async function selectRelevantSkills(agentId, query, k = 3) {
    const id = assertAgentId(agentId);
    const state = await ensureAgentComputer({ id });
    const activeSkills = state.skills.filter(s => s.active !== false);
    const limit = Math.max(1, Math.min(10, Number(k) || 3));
    if (activeSkills.length === 0) return { skills: [], promptBlock: '' };

    const qText = String(query || '').trim();
    const qNorm = normalizeAz(qText);
    const qTokens = [...new Set(tokenizeAz(qText))];
    const qEmb = qText ? embed(id, qText) : null;

    const scored = activeSkills.map((skill) => {
      const skillText = [skill.name, skill.description, skill.instructions, ...(skill.tags || [])]
        .filter(Boolean)
        .join(' ');
      let score = 0;
      if (qEmb) {
        const sim = Math.max(0, cosine(qEmb, embed(id, skillText)));
        const sTokens = tokenizeAz(skillText);
        const sSet = new Set(sTokens);
        let hits = 0;
        for (const qt of qTokens) {
          if (sSet.has(qt) || (qt.length >= 4 && sTokens.some(st => st.startsWith(qt) || qt.startsWith(st)))) {
            hits += 1;
          }
        }
        const kwOverlap = qTokens.length > 0 ? hits / qTokens.length : 0;
        const nameMatch = qNorm.includes(normalizeAz(skill.name)) ? 0.25 : 0;
        score = 0.65 * sim + 0.35 * kwOverlap + nameMatch + Math.min(0.1, (skill.level - 1) * 0.005);
      } else {
        score = skill.level * 0.01 + skill.xp * 0.001;
      }
      return { skill, score };
    });

    scored.sort((a, b) => b.score - a.score || b.skill.xp - a.skill.xp);
    const selected = scored.slice(0, limit).map(entry => ({
      ...entry.skill,
      tags: [...entry.skill.tags],
      score: Math.round(entry.score * 10000) / 10000,
    }));

    const lines = selected.map((s) => {
      const detail = s.instructions || s.description || 'Peşəkar tətbiq et.';
      return `- **${s.name}** (Səviyyə ${s.level}, XP ${s.xp}/100): ${detail}`;
    });
    const promptBlock = lines.length
      ? `Aktiv və mövzuya uyğun bacarıqların:\n${lines.join('\n')}`
      : '';

    return { skills: selected, promptBlock };
  }

  /**
   * 128 -> 48 (ReLU) -> 24 (L2 norm) sinir şəbəkəsi irəli keçidi (<1ms).
   * @param {string} agentId
   * @param {string} text
   * @returns {Float32Array}
   */
  function embed(agentId, text) {
    const state = ensureBrainSync(agentId);
    const x = featurize(text);
    const out = new Float32Array(EMB_DIM);
    forwardToBuffer(state.weights, x, out, false);
    return out;
  }

  function runMicroSgdStep(weights, x, targetEmb, targetReward) {
    const lr = 0.03;
    const decay = 1e-4;
    const { w1, b1, w2, b2, wq, bq } = weights;

    const z2Norm = forwardToBuffer(weights, x, scratchEmb, true);

    // Keyfiyyət başlığı (24 -> 1 + sigmoid)
    let qLogit = bq[0];
    for (let k = 0; k < EMB_DIM; k++) {
      qLogit += wq[k] * scratchEmb[k];
    }
    const qHat = 1 / (1 + Math.exp(-clamp(qLogit, -15, 15)));
    const qErr = qHat - targetReward;
    const qLoss = 0.5 * qErr * qErr;
    const dQLogit = qErr * qHat * (1 - qHat);

    // Özünənəzarətli rekonstruksiya/kontrastiv itki + keyfiyyət başlığı qradienti
    let recDot = 0;
    let recLoss = 0;
    for (let k = 0; k < EMB_DIM; k++) {
      const diff = scratchEmb[k] - targetEmb[k];
      recLoss += 0.5 * diff * diff;
      const gEmb = diff + dQLogit * wq[k];
      scratchDZ2[k] = gEmb;
      recDot += gEmb * scratchEmb[k];
    }

    const invZ2Norm = 1 / Math.max(z2Norm, 1e-6);
    for (let k = 0; k < EMB_DIM; k++) {
      scratchDZ2[k] = (scratchDZ2[k] - recDot * scratchEmb[k]) * invZ2Norm;
    }

    // Keyfiyyət başlığı çəkilərinin yenilənməsi
    bq[0] -= lr * (clamp(dQLogit, -1, 1) + decay * bq[0]);
    for (let k = 0; k < EMB_DIM; k++) {
      const grad = clamp(dQLogit * scratchEmb[k], -1, 1);
      wq[k] -= lr * (grad + decay * wq[k]);
    }

    // Gizli qat qradienti dH1 = W2^T * dZ2 * ReLU'(h1)
    scratchDH1.fill(0);
    for (let k = 0; k < EMB_DIM; k++) {
      const dz = clamp(scratchDZ2[k], -1, 1);
      const row = k * HIDDEN_DIM;
      b2[k] -= lr * (dz + decay * b2[k]);
      for (let i = 0; i < HIDDEN_DIM; i++) {
        if (scratchH1[i] > 0) {
          scratchDH1[i] += w2[row + i] * dz;
        }
        const gW2 = clamp(dz * scratchH1[i], -1, 1);
        w2[row + i] -= lr * (gW2 + decay * w2[row + i]);
      }
    }

    // Giriş qatı çəkilərinin yenilənməsi
    for (let i = 0; i < HIDDEN_DIM; i++) {
      if (scratchH1[i] <= 0) continue;
      const dh = clamp(scratchDH1[i], -1, 1);
      b1[i] -= lr * (dh + decay * b1[i]);
      const row = i * INPUT_DIM;
      for (let j = 0; j < INPUT_DIM; j++) {
        const xj = x[j];
        if (xj === 0) {
          w1[row + j] -= lr * decay * w1[row + j];
        } else {
          const gW1 = clamp(dh * xj, -1, 1);
          w1[row + j] -= lr * (gW1 + decay * w1[row + j]);
        }
      }
    }

    return recLoss + qLoss;
  }

  async function trainStep(agentId, { text = '', topic = '', skillNames = [], reward = 1, kind = 'experience' } = {}) {
    const id = assertAgentId(agentId);
    const state = await ensureAgentComputer({ id });
    const fullText = [topic, text].filter(Boolean).join('\n').trim() || (Array.isArray(skillNames) ? skillNames.join(' ') : '') || id;

    const x = featurize(fullText);
    const augText = topic
      ? `${topic} ${String(text || '').slice(0, Math.ceil(String(text || '').length * 0.6))}`
      : String(text || fullText).slice(0, Math.max(16, Math.ceil(fullText.length * 0.65)));
    const xAug = featurize(augText);

    // Dayanıqlı özünənəzarətli hədəf: sabit proyeksiyalı struktur + augmentasiya edilmiş görünüş
    foldTarget128to24(x, scratchTarget);
    forwardToBuffer(state.weights, xAug, scratchAugEmb, false);
    for (let k = 0; k < EMB_DIM; k++) {
      scratchTarget[k] = 0.6 * scratchTarget[k] + 0.4 * scratchAugEmb[k];
    }
    l2Normalize(scratchTarget);

    const targetReward = clamp(Number(reward) || 0, 0, 1);

    let lastLoss = 0;
    for (let step = 0; step < 2; step++) {
      lastLoss = runMicroSgdStep(state.weights, x, scratchTarget, targetReward);
    }

    const cleanLoss = Math.round(clamp(lastLoss, 0, 10) * 1e5) / 1e5;
    const profile = state.profile;
    profile.epochs += 1;
    profile.lossHistory.push(cleanLoss);
    if (profile.lossHistory.length > 20) {
      profile.lossHistory.splice(0, profile.lossHistory.length - 20);
    }
    profile.avgLoss = Math.round(
      (profile.lossHistory.reduce((a, b) => a + b, 0) / profile.lossHistory.length) * 1e5,
    ) / 1e5;

    const xpGain = XP_BY_KIND[kind] ?? 10;
    profile.xp += xpGain;
    profile.level = computeLevel(profile.xp);
    const nowIso = new Date().toISOString();
    profile.lastStudiedAt = nowIso;
    if (topic) profile.lastTopic = String(topic).trim().slice(0, 140);
    profile.updatedAt = nowIso;

    // Uyğun bacarıqların XP / səviyyəsini artır
    const explicitSet = new Set(
      (Array.isArray(skillNames) ? skillNames : []).map(n => normalizeAz(n)).filter(Boolean),
    );
    const textTokens = new Set(tokenizeAz(`${topic} ${text}`.slice(0, 1200)));
    let skillsChanged = false;
    for (const sk of state.skills) {
      const normName = normalizeAz(sk.name);
      const normId = normalizeAz(sk.id);
      const isExplicit = explicitSet.has(normName) || explicitSet.has(normId);
      const nameTokens = tokenizeAz(`${sk.name} ${(sk.tags || []).join(' ')}`);
      const isTopicMatch = nameTokens.some(t => t.length >= 3 && textTokens.has(t));
      if (!isExplicit && !isTopicMatch) continue;

      const boost = isExplicit ? 10 : 4;
      sk.xp = clamp((sk.xp || 0) + boost, 0, 100);
      sk.level = clamp(Math.floor(sk.xp / 10) + 1, 1, 100);
      sk.updatedAt = nowIso;
      skillsChanged = true;
    }

    const base = agentBaseDir(id);
    const writes = [
      writeJsonAtomic(path.join(base, 'profile.json'), profile, true),
      writeJsonAtomic(path.join(base, 'brain.weights.json'), serializeWeights(state.weights), false),
    ];
    if (skillsChanged) {
      writes.push(writeJsonAtomic(path.join(base, 'skills.json'), state.skills, true));
    }
    await Promise.all(writes);

    return {
      loss: cleanLoss,
      avgLoss: profile.avgLoss,
      epochs: profile.epochs,
      xp: profile.xp,
      level: profile.level,
    };
  }

  async function recordActivity(agentId, type, meta = {}) {
    const id = assertAgentId(agentId);
    const state = await ensureAgentComputer({ id });
    const p = state.profile;
    if (type === 'task') p.tasksDone += 1;
    else if (type === 'approval') p.approvals += 1;
    else if (type === 'revision') p.revisions += 1;
    else if (type === 'discussion') p.discussions += 1;
    else if (type === 'research') p.researchCount += 1;

    if (meta?.topic) p.lastTopic = String(meta.topic).trim().slice(0, 140);
    p.updatedAt = new Date().toISOString();

    await writeJsonAtomic(path.join(agentBaseDir(id), 'profile.json'), p, true);
    return getAgentDashboard(id);
  }

  async function grantXp(agentId, targetXp, { level = null, kind = 'onboarding' } = {}) {
    const id = assertAgentId(agentId);
    const state = await ensureAgentComputer({ id });
    const p = state.profile;
    const minXp = Math.max(0, Number(targetXp) || 0);
    if (p.xp < minXp) {
      p.xp = minXp;
    }
    p.level = Math.max(computeLevel(p.xp), Number(level) || 1);
    p.updatedAt = new Date().toISOString();
    if (kind && !p.lastTopic) p.lastTopic = String(kind);
    await writeJsonAtomic(path.join(agentBaseDir(id), 'profile.json'), p, true);
    return getAgentDashboard(id);
  }

  async function getAgentDashboard(agentId) {
    const id = assertAgentId(agentId);
    const state = await ensureAgentComputer({ id });
    const files = await listComputerFiles(id);
    const p = state.profile;
    const activeSkills = state.skills.filter(s => s.active !== false);
    const skillMastery = activeSkills.length
      ? Math.round(activeSkills.reduce((acc, s) => acc + (Number(s.xp) || 0), 0) / activeSkills.length)
      : 0;

    return {
      agentId: id,
      level: p.level,
      xp: p.xp,
      nextLevelXp: computeNextLevelXp(p.level),
      epochs: p.epochs,
      avgLoss: p.avgLoss,
      lossHistory: [...p.lossHistory],
      skillMastery,
      skillsCount: state.skills.length,
      tasksDone: p.tasksDone,
      approvals: p.approvals,
      revisions: p.revisions,
      discussions: p.discussions,
      researchCount: p.researchCount,
      computerFilesCount: files.length,
      lastStudiedAt: p.lastStudiedAt,
      lastTopic: p.lastTopic,
      neuralArch: '128→48→24 Float32 MLP',
    };
  }

  async function resolveKnownAgentIds(activeAgentIds) {
    if (Array.isArray(activeAgentIds) && activeAgentIds.length > 0) {
      return activeAgentIds.map(assertAgentId);
    }
    const ids = new Set(brains.keys());
    if (existsSync(agentsDir)) {
      const entries = await readdir(agentsDir, { withFileTypes: true }).catch(() => []);
      for (const e of entries) {
        if (e.isDirectory() && AGENT_ID_RE.test(e.name)) ids.add(e.name);
      }
    }
    return [...ids];
  }

  async function getOfficeLearningDashboard(activeAgentIds = null) {
    const ids = await resolveKnownAgentIds(activeAgentIds);
    const agents = await Promise.all(ids.map(id => getAgentDashboard(id)));

    const totalEpochs = agents.reduce((acc, a) => acc + a.epochs, 0);
    const totalXp = agents.reduce((acc, a) => acc + a.xp, 0);
    const totalSkills = agents.reduce((acc, a) => acc + a.skillsCount, 0);
    const totalComputerFiles = agents.reduce((acc, a) => acc + a.computerFilesCount, 0);
    const avgLevel = agents.length
      ? Math.round((agents.reduce((acc, a) => acc + a.level, 0) / agents.length) * 100) / 100
      : 0;

    let totalWeightBytes = 0;
    for (const st of brains.values()) {
      totalWeightBytes += st.weights.w1.byteLength
        + st.weights.b1.byteLength
        + st.weights.w2.byteLength
        + st.weights.b2.byteLength
        + st.weights.wq.byteLength
        + st.weights.bq.byteLength;
    }
    const ramFootprintMb = Math.round((totalWeightBytes / (1024 * 1024)) * 10000) / 10000;

    const topLearners = [...agents]
      .sort((a, b) => b.xp - a.xp || b.level - a.level || b.epochs - a.epochs)
      .slice(0, 5);

    return {
      totalEpochs,
      totalXp,
      totalSkills,
      totalComputerFiles,
      avgLevel,
      autoStudy: autoStudyEnabled,
      ramFootprintMb,
      topLearners,
      agents,
    };
  }

  async function exportAgentBrain(agentId) {
    const id = assertAgentId(agentId);
    const state = await ensureAgentComputer({ id });
    const fileEntries = await listComputerFiles(id);
    const computerFiles = [];
    for (const f of fileEntries) {
      const readRes = await readComputerFile(id, f.path).catch(() => null);
      if (readRes) computerFiles.push({ path: readRes.path, content: readRes.content });
    }

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      agentId: id,
      profile: { ...state.profile, lossHistory: [...state.profile.lossHistory] },
      skills: state.skills.map(s => ({ ...s, tags: [...s.tags] })),
      weights: serializeWeights(state.weights),
      computerFiles,
    };
  }

  async function importAgentBrain(agentId, brain) {
    const id = assertAgentId(agentId);
    if (!brain || typeof brain !== 'object') {
      throw makeError(400, 'Yanlış beyin paketi');
    }
    if (brain.version !== undefined && brain.version !== 1) {
      throw makeError(400, 'Dəstəklənməyən beyin versiyası');
    }

    const parsedWeights = parseWeights(brain.weights);
    if (!parsedWeights) {
      throw makeError(400, 'Yanlış və ya zədələnmiş neyron çəkiləri');
    }

    const rawFiles = Array.isArray(brain.computerFiles) ? brain.computerFiles : [];
    const validatedFiles = [];
    for (const item of rawFiles) {
      if (!item || typeof item !== 'object') continue;
      const { abs, posixRel } = validateComputerRelPath(id, item.path);
      const body = String(item.content ?? '');
      if (Buffer.byteLength(body, 'utf8') > MAX_COMPUTER_FILE_BYTES) {
        throw makeError(400, `Fayl 100KB limitini aşır: ${posixRel}`);
      }
      validatedFiles.push({ abs, posixRel, body });
    }

    const base = agentBaseDir(id);
    const compDir = path.join(base, 'computer');
    await Promise.all(
      COMPUTER_FOLDERS.map(sub => mkdir(path.join(compDir, sub), { recursive: true })),
    );

    const profile = normalizeProfile(brain.profile, id);
    const skills = Array.isArray(brain.skills)
      ? brain.skills.map(s => normalizeSkill(s)).filter(Boolean)
      : [];

    await Promise.all([
      writeJsonAtomic(path.join(base, 'profile.json'), profile, true),
      writeJsonAtomic(path.join(base, 'skills.json'), skills, true),
      writeJsonAtomic(path.join(base, 'brain.weights.json'), serializeWeights(parsedWeights), false),
      ...validatedFiles.map(f => writeTextAtomic(f.abs, f.body)),
    ]);

    brains.set(id, {
      agentId: id,
      profile,
      skills,
      weights: parsedWeights,
      studyCursor: 0,
    });

    const dashboard = await getAgentDashboard(id);
    return {
      ok: true,
      agentId: id,
      dashboard,
      importedFiles: validatedFiles.length,
      importedSkills: skills.length,
    };
  }

  async function runAutoStudyTick() {
    if (!autoStudyEnabled || autoStudyRunning) return;
    autoStudyRunning = true;
    try {
      const fromHook = getActiveAgentIds ? getActiveAgentIds() : null;
      const candidates = await resolveKnownAgentIds(Array.isArray(fromHook) && fromHook.length ? fromHook : null);
      if (candidates.length === 0) return;

      const agentId = candidates[roundRobinIdx % candidates.length];
      roundRobinIdx = (roundRobinIdx + 1) % candidates.length;

      const state = await ensureAgentComputer({ id: agentId });
      const files = await listComputerFiles(agentId);
      const items = [];

      for (const f of files) {
        items.push({ kind: 'file', path: f.path });
      }
      for (const s of state.skills) {
        if (s.active !== false) items.push({ kind: 'skill', skill: s });
      }
      if (items.length === 0) return;

      const pick = items[state.studyCursor % items.length];
      state.studyCursor = (state.studyCursor + 1) % items.length;

      let text = '';
      let topic = '';
      let skillNames = [];
      if (pick.kind === 'file') {
        const readRes = await readComputerFile(agentId, pick.path).catch(() => null);
        if (!readRes || !readRes.content.trim()) return;
        text = readRes.content.slice(0, 1500);
        topic = pick.path;
      } else {
        const sk = pick.skill;
        text = [sk.name, sk.description, sk.instructions, ...(sk.tags || [])].filter(Boolean).join('\n');
        topic = sk.name;
        skillNames = [sk.name];
      }

      await trainStep(agentId, {
        text,
        topic,
        skillNames,
        reward: 0.85,
        kind: 'auto-study',
      });

      const dashboard = await getAgentDashboard(agentId);
      onLearningEvent?.({ type: 'study', agentId, dashboard });
    } catch {
      // Arxa plan özünütəlimi heç vaxt prosesi dayandırmamalıdır
    } finally {
      autoStudyRunning = false;
    }
  }

  function startAutoStudy() {
    autoStudyEnabled = true;
    if (autoStudyTimer) return true;
    autoStudyTimer = setInterval(() => {
      setImmediate(() => {
        runAutoStudyTick().catch(() => {});
      });
    }, autoStudyIntervalMs);
    autoStudyTimer.unref?.();
    return true;
  }

  function stopAutoStudy() {
    autoStudyEnabled = false;
    if (autoStudyTimer) {
      clearInterval(autoStudyTimer);
      autoStudyTimer = null;
    }
    return false;
  }

  function setAutoStudy(enabled) {
    return enabled ? startAutoStudy() : stopAutoStudy();
  }

  function isAutoStudyEnabled() {
    return autoStudyEnabled;
  }

  return {
    init,
    ensureAgentComputer,
    listComputerFiles,
    readComputerFile,
    writeComputerFile,
    deleteComputerFile,
    searchComputer,
    listSkills,
    addSkill,
    toggleSkill,
    deleteSkill,
    selectRelevantSkills,
    featurize,
    embed,
    cosine,
    trainStep,
    startAutoStudy,
    stopAutoStudy,
    setAutoStudy,
    isAutoStudyEnabled,
    recordActivity,
    grantXp,
    getAgentDashboard,
    getOfficeLearningDashboard,
    exportAgentBrain,
    importAgentBrain,
  };
}
