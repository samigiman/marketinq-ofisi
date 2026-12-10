// İş yaddaşı: hər personajın yalnız ofisdəki xatirələri.
// Yerli JSONL + sürətli BM25/token axtarışı (əsas yol) və istəyə bağlı Ruflo (AgentDB).

import { spawn } from 'node:child_process';
import { appendFile, readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const AZ_CHAR_MAP = {
  ə: 'e', Ə: 'e',
  ı: 'i', I: 'i', İ: 'i',
  ö: 'o', Ö: 'o',
  ü: 'u', Ü: 'u',
  ş: 's', Ş: 's',
  ç: 'c', Ç: 'c',
  ğ: 'g', Ğ: 'g',
};

function normalizeAz(str) {
  return String(str || '')
    .replace(/[əƏıIİöÖüÜşŞçÇğĞ]/g, ch => AZ_CHAR_MAP[ch] || ch)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');
}

function tokenize(str) {
  const norm = normalizeAz(str);
  const tokens = norm.split(/[^a-z0-9]+/).filter(Boolean);
  const longTokens = tokens.filter(t => t.length >= 2);
  return longTokens.length > 0 ? longTokens : tokens;
}

function cleanInlineMarkdown(str) {
  return String(str || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateClean(str, maxLen = 420) {
  const s = String(str || '').trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen - 3);
  const lastSpace = cut.lastIndexOf(' ');
  const base = lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut;
  return base.trimEnd() + '...';
}

export function distill(text, kind = 'is') {
  const raw = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!raw) return '';

  const maxLen = 420;
  const flat = cleanInlineMarkdown(raw.replace(/^#{1,6}\s+/gm, ''));
  if (flat.length <= maxLen && !/^[-*•]\s+/m.test(raw) && !/^#{1,6}\s+/m.test(raw)) {
    return flat;
  }

  const nextSteps = [];
  const headings = [];
  const bullets = [];
  const prose = [];

  for (const rawLine of raw.split('\n')) {
    const line = rawLine.trim();
    if (!line || /^```/.test(line) || /^---+$/.test(line)) continue;

    if (/növbəti addım\s*:/i.test(line) || /next step\s*:/i.test(line)) {
      const cleaned = cleanInlineMarkdown(line.replace(/^[-*•\d.)]+\s*/, ''));
      if (cleaned) nextSteps.push(cleaned);
      continue;
    }

    const headingMatch = line.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      const cleaned = cleanInlineMarkdown(headingMatch[1]);
      if (cleaned) headings.push(cleaned);
      continue;
    }

    const bulletMatch = line.match(/^(?:[-*•]|\d+[.)])\s+(.+)$/);
    if (bulletMatch) {
      const cleaned = cleanInlineMarkdown(bulletMatch[1]);
      if (cleaned) bullets.push(cleaned);
      continue;
    }

    const cleaned = cleanInlineMarkdown(line);
    if (cleaned) prose.push(cleaned);
  }

  const ordered = [];
  const seen = new Set();
  const pushUnique = item => {
    const key = normalizeAz(item);
    if (!key || seen.has(key)) return;
    seen.add(key);
    ordered.push(item);
  };

  if (kind === 'ders') {
    for (const item of [...nextSteps, ...bullets, ...headings]) pushUnique(item);
  } else {
    for (const item of [...headings.slice(0, 2), ...bullets.slice(0, 5), ...nextSteps]) pushUnique(item);
  }

  if (ordered.length === 0) {
    const sentences = prose.join(' ').split(/(?<=[.!?])\s+/).filter(Boolean);
    for (const s of sentences.slice(0, 4)) pushUnique(s);
  } else if (ordered.join(' · ').length < 220 && prose.length > 0) {
    const sentences = prose.join(' ').split(/(?<=[.!?])\s+/).filter(Boolean);
    for (const s of sentences.slice(0, 2)) pushUnique(s);
  }

  const joined = ordered.join(' · ').trim() || flat;
  return truncateClean(joined, maxLen);
}

function extractJsonSafe(raw) {
  if (!raw || typeof raw !== 'string') return null;

  const lastOpen = raw.lastIndexOf('{');
  if (lastOpen >= 0) {
    try {
      const direct = JSON.parse(raw.slice(lastOpen));
      if (direct && typeof direct === 'object' && Array.isArray(direct.results)) {
        return direct;
      }
    } catch {
      // Balanslı axtarışa keç
    }
  }

  let fallback = null;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== '{') continue;
    let depth = 0;
    let inStr = false;
    let escaped = false;
    for (let j = i; j < raw.length; j++) {
      const ch = raw[j];
      if (inStr) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try {
            const parsed = JSON.parse(raw.slice(i, j + 1));
            if (parsed && typeof parsed === 'object') {
              if (Array.isArray(parsed.results)) fallback = parsed;
              else if (!fallback) fallback = parsed;
            }
          } catch {
            // növbəti bloku yoxla
          }
          i = j;
          break;
        }
      }
    }
  }
  return fallback;
}

function matchesWorkspace(item, workspaceId) {
  if (!workspaceId) return true;
  if (!item.workspaceId) return true;
  return item.workspaceId === workspaceId;
}

export function createMemory(root, opts = {}) {
  const dir = opts.memoryDir || path.join(root, 'yaddas');
  const db = path.join(dir, 'ofis.db');
  const bin = path.join(root, 'node_modules', '.bin', 'ruflo');
  const enableRuflo = opts.enableRuflo !== false;
  const ruflo = { available: enableRuflo && existsSync(bin), lastError: '' };
  let queue = Promise.resolve();
  let dirReady = false;

  const ensureDir = async () => {
    if (dirReady) return;
    await mkdir(dir, { recursive: true });
    dirReady = true;
  };

  const run = (args, timeoutMs = 60000) => new Promise((resolve, reject) => {
    // Claude Code-un içindən işə salınanda CLAUDE_PROJECT_DIR və s. miras qalır və Ruflo
    // özünü HƏMİN layihəyə quraşdırır (hook-lar, plugin-lər, CLAUDE.md). Bunların hamısını silirik;
    // Ruflo yalnız yaddas/ qovluğunu görür.
    const env = {
      npm_config_update_notifier: 'false',
      CLAUDE_FLOW_DB_PATH: db,
      CLAUDE_PROJECT_DIR: dir,
      RUFLO_NO_SKILLS_SH: '1',
      CLAUDE_FLOW_HOOKS_ENABLED: 'false',
    };
    for (const [k, v] of Object.entries(process.env)) {
      if (!/^(CLAUDE|ANTHROPIC|RUFLO|CLAUDE_FLOW)/.test(k) && !(k in env)) env[k] = v;
    }
    const p = spawn(bin, args, { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const t = setTimeout(() => { p.kill('SIGTERM'); reject(new Error('ruflo vaxt aşımı')); }, timeoutMs);
    p.stdout.on('data', d => (out += d));
    p.stderr.on('data', d => (err += d));
    p.on('error', e => { clearTimeout(t); reject(e); });
    p.on('close', code => {
      clearTimeout(t);
      code === 0 ? resolve(out) : reject(new Error((err || out).trim().split('\n').pop() || `ruflo kod ${code}`));
    });
  });

  const ns = id => `ofis-${id}`;
  const jsonl = id => path.join(dir, `${id}.jsonl`);
  const sharedJsonl = () => path.join(dir, '_shared.jsonl');

  async function init() {
    await ensureDir();
  }

  async function readJsonlSafe(filePath) {
    let raw;
    try {
      raw = await readFile(filePath, 'utf8');
    } catch {
      return [];
    }
    const entries = [];
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object') entries.push(parsed);
      } catch {
        // Zədələnmiş sətir qalan yaddaşı pozmamalıdır
      }
    }
    return entries;
  }

  // Xatirə yaz (növbəyə düşür, gözləmək lazım deyil).
  function remember(agentId, text, kind = 'qeyd', memOpts = {}) {
    const options = memOpts && typeof memOpts === 'object' ? memOpts : {};
    const workspaceId = options.workspaceId || 'default';
    const shared = Boolean(options.shared);
    const lesson = Boolean(options.lesson);
    const sourceFile = options.sourceFile ?? null;
    const finalKind = lesson ? 'ders' : (kind || 'qeyd');
    const cleanText = distill(text, finalKind);

    const item = {
      t: Date.now(),
      kind: finalKind,
      workspaceId,
      file: sourceFile,
      text: cleanText,
    };

    const line = JSON.stringify(item) + '\n';
    const local = ensureDir()
      .then(async () => {
        await appendFile(jsonl(agentId), line);
        if (shared) {
          const sharedItem = { ...item, agentId };
          await appendFile(sharedJsonl(), JSON.stringify(sharedItem) + '\n');
        }
      })
      .catch(() => {});

    if (!ruflo.available) return local;

    queue = queue
      .then(() => run([
        'memory', 'store',
        '-k', `${agentId}-${item.t}`,
        '--value', item.text,
        '-n', ns(agentId),
        '--path', db,
        '--tags', finalKind,
        '--provenance', 'agent_output',
      ], 120000))
      .catch(e => { ruflo.lastError = e.message; });

    return local;
  }

  async function recent(agentId, n = 8, filterOpts = {}) {
    if (n <= 0) return [];
    const optsObj = typeof filterOpts === 'string' ? { workspaceId: filterOpts } : (filterOpts || {});
    const entries = await readJsonlSafe(jsonl(agentId));
    const filtered = optsObj.workspaceId
      ? entries.filter(e => matchesWorkspace(e, optsObj.workspaceId))
      : entries;
    return filtered.slice(-n);
  }

  async function recentShared(n = 8, workspaceId = null) {
    if (n <= 0) return [];
    const entries = await readJsonlSafe(sharedJsonl());
    const filtered = workspaceId
      ? entries.filter(e => matchesWorkspace(e, workspaceId))
      : entries;
    return filtered.slice(-n);
  }

  async function lessons(agentId, n = 6, workspaceId = null) {
    if (n <= 0) return [];
    const entries = await readJsonlSafe(jsonl(agentId));
    const filtered = entries.filter(
      e => e.kind === 'ders' && matchesWorkspace(e, workspaceId)
    );
    return filtered.slice(-n);
  }

  async function count(agentId, filterOpts = {}) {
    const optsObj = typeof filterOpts === 'string' ? { workspaceId: filterOpts } : (filterOpts || {});
    const entries = await readJsonlSafe(jsonl(agentId));
    if (!optsObj.workspaceId) return entries.length;
    return entries.filter(e => matchesWorkspace(e, optsObj.workspaceId)).length;
  }

  // Sürətli yerli BM25/token axtarışı + istəyə bağlı Ruflo semantik axtarışı.
  async function recall(agentId, query, n = 4, recallOpts = {}) {
    if (!query || n <= 0) return [];
    const optsObj = typeof recallOpts === 'string' ? { workspaceId: recallOpts } : (recallOpts || {});
    const workspaceId = optsObj.workspaceId || null;
    const queryTokens = [...new Set(tokenize(query))];
    if (queryTokens.length === 0) return [];

    const [ownEntries, sharedEntries] = await Promise.all([
      readJsonlSafe(jsonl(agentId)),
      readJsonlSafe(sharedJsonl()),
    ]);

    const seenTexts = new Set();
    const docs = [];
    for (const entry of [...ownEntries, ...sharedEntries]) {
      if (!entry?.text || !matchesWorkspace(entry, workspaceId)) continue;
      const text = String(entry.text).trim();
      if (!text || seenTexts.has(text)) continue;
      seenTexts.add(text);

      const tokens = tokenize(text);
      if (tokens.length === 0) continue;

      const tf = new Map();
      for (const tok of tokens) {
        tf.set(tok, (tf.get(tok) || 0) + 1);
      }
      docs.push({ entry, text, tokens, tf, len: tokens.length });
    }

    let localMatches = [];
    if (docs.length > 0) {
      const N = docs.length;
      const avgdl = docs.reduce((acc, d) => acc + d.len, 0) / N || 1;
      const k1 = 1.5;
      const b = 0.75;

      const df = new Map();
      for (const qt of queryTokens) {
        let freq = 0;
        for (const d of docs) {
          if (d.tf.has(qt) || (qt.length >= 4 && d.tokens.some(t => t.startsWith(qt) || qt.startsWith(t)))) {
            freq++;
          }
        }
        df.set(qt, freq);
      }

      const scored = [];
      for (const d of docs) {
        let score = 0;
        for (const qt of queryTokens) {
          const docFreq = df.get(qt) || 0;
          if (docFreq === 0) continue;
          const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));

          let termFreq = d.tf.get(qt) || 0;
          if (termFreq === 0 && qt.length >= 4) {
            let prefixHits = 0;
            for (const tok of d.tokens) {
              if (tok.startsWith(qt) || qt.startsWith(tok)) prefixHits++;
            }
            termFreq = prefixHits * 0.6;
          }
          if (termFreq === 0) continue;

          const denom = termFreq + k1 * (1 - b + b * (d.len / avgdl));
          score += idf * ((termFreq * (k1 + 1)) / denom);
        }

        if (score > 0) {
          scored.push({ text: d.text, score, t: Number(d.entry.t) || 0 });
        }
      }

      scored.sort((a, bScore) => (bScore.score - a.score) || (bScore.t - a.t));
      localMatches = scored.slice(0, n).map(s => s.text);
    }

    if (process.env.RUFLO_SEARCH === '1' && ruflo.available) {
      try {
        const out = await run([
          'memory', 'search',
          '-q', String(query).slice(0, 200),
          '-n', ns(agentId),
          '--path', db,
          '-l', String(n),
          '--format', 'json',
        ], 4000);
        const parsed = extractJsonSafe(out);
        const rufloPreviews = (parsed?.results || [])
          .filter(r => r && r.score > 0.35 && r.preview)
          .map(r => String(r.preview).trim());
        return [...new Set([...localMatches, ...rufloPreviews])].slice(0, n);
      } catch (e) {
        ruflo.lastError = e.message;
      }
    }

    return localMatches;
  }

  return {
    init,
    distill,
    remember,
    recent,
    recentShared,
    lessons,
    recall,
    count,
    ruflo,
    dir,
  };
}
