// İş yaddaşı: hər personajın yalnız ofisdəki xatirələri.
// Əsas mənbə Ruflo-nun yaddaşıdır (AgentDB, semantik axtarış). Hər xatirə həm də yerli JSONL-ə yazılır,
// ona görə Ruflo işləməsə də son xatirələr itmir; axtarışdan sonra tam mətn də oradan götürülür.
//
// Model: Ruflo-nun standart modeli (all-MiniLM-L6-v2) yalnız ingiliscədir və Azərbaycan dilində mənanı tutmur.
// Biz multilingual-e5-small (384 ölçü, ~118 MB, 8-bit) qoşuruq: Ruflo modeli işlədiyi qovluqdakı
// .claude-flow/embeddings.json-dan oxuyur. e5 mətndən əvvəl "passage: " / "query: " istəyir — bunu burada əlavə edirik.
// MEMORY_MODEL=minilm köhnə modelə qaytarır.
//
// Unudaraq öyrənmə (forget.mjs): iş xatirələri tam qalır, gündəlik xatirələr zamanla solur və unudulur,
// yada düşən xatirə möhkəmlənir. Möhkəmlik <id>.guc.json-da saxlanır; JSONL arxivdir, heç nə silinmir.
//
// Əlavələr:
//  - Hər xatirənin əhəmiyyəti (imp 1..10) var; əhval dəyişəndə yaranan xatirə daha gec solur.
//  - write(): yazmazdan əvvəl oxşar xatirə axtarılır (add / update / noop), təkrarlar yığılmır.
//  - reflect(): əhəmiyyət cəmi həddi keçəndə agent özü haqqında qısa "düşüncə" yazır (<id>.meta.json).
//  - consolidate(): köhnə iş xatirələri "bilik" qeydinə yığılır, əsilləri <id>.arxiv.jsonl-ə köçür (silinmir).
//  - JSONL oxunuşu agent üzrə keşlənir (fayl mtime/ölçü dəyişəndə yenilənir).
//  - backfill(): Ruflo hazır olmayanda (ilk model yüklənməsi) və ya Ruflo xətasında yalnız JSONL-ə düşən xatirələr
//    sonradan Ruflo-ya köçürülür. Ruflo-da olduğu bilinən id-lər <id>.rf.json-dadır ({ ids, at, sync }).

import { spawn } from './bin.mjs'; // Windows-da .cmd proqramlarını da tapır
import { track, stopProc } from './proc.mjs';
import { appendFile, readFile, writeFile, mkdir, rename, link, readdir, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { classify, initialStrength, reinforce, view, importanceOf, clampImp, moodFactor, jaccard, DAY } from './forget.mjs';

const MODELS = {
  e5: { id: 'Xenova/multilingual-e5-small', passage: 'passage: ', query: 'query: ' },
  minilm: { id: 'Xenova/all-MiniLM-L6-v2', passage: '', query: '' },
};
const HF = 'https://huggingface.co';
const MODEL_FILES = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx'];
// Ruflo ilə eyni keş qovluğu (memory/model-cache-dir.js).
const cacheDir = () => process.env.TRANSFORMERS_CACHE || process.env.HF_HOME || path.join(os.homedir(), '.cache', 'ruflo', 'models');

export function createMemory(root, dir = path.join(root, 'yaddas'), { now = () => Date.now() } = {}) {
  const db = path.join(dir, 'ofis.db');
  const bin = path.join(root, 'node_modules', '.bin', 'ruflo');
  const model = MODELS[process.env.MEMORY_MODEL] || MODELS.e5;
  // available: Ruflo quraşdırılıb; ready: model yüklənib və baza bu modelə uyğundur.
  // MEMORY_RUFLO=0: yalnız yerli yaddaş (testlər və Ruflo-suz iş üçün).
  // backfill: son köçürmənin vəziyyəti (yerində yenilənir; server /api/health üçün oxuyur).
  const ruflo = { available: process.env.MEMORY_RUFLO !== '0' && existsSync(bin), ready: false, model: model.id, lastError: '',
    backfill: { remaining: 0, stored: 0, at: 0 } };
  const BACKFILL_MS = Math.max(1000, +process.env.BACKFILL_MS || 600000);
  let queue = Promise.resolve();
  let seq = 0; // eyni millisaniyədə yazılan xatirələrin açarı üst-üstə düşməsin

  // Hər Ruflo prosesi modeli ayrıca yükləyir: 8 paralel axtarış hərəsi ~14 s çəkir (tək 1.3 s). Ona görə eyni anda
  // ən çox RUFLO_MAX (2) proses; qalanı növbə gözləyir, vaxt limiti proses başlayandan sayılır.
  const RUFLO_MAX = Math.max(1, +process.env.RUFLO_MAX || 2);
  let active = 0; const waiters = [];
  const acquire = () => new Promise(r => (active < RUFLO_MAX ? (active++, r()) : waiters.push(r)));
  const release = () => { const n = waiters.shift(); n ? n() : active--; };
  const run = async (args, timeoutMs = 60000) => { await acquire(); try { return await spawnRuflo(args, timeoutMs); } finally { release(); } };

  const spawnRuflo = (args, timeoutMs) => new Promise((resolve, reject) => {
    // Claude Code-un içindən işə salınanda CLAUDE_PROJECT_DIR və s. miras qalır və Ruflo
    // özünü HƏMİN layihəyə quraşdırır (hook-lar, plugin-lər, CLAUDE.md). Bunların hamısını silirik;
    // Ruflo yalnız yaddas/ qovluğunu görür.
    const env = { npm_config_update_notifier: 'false', CLAUDE_FLOW_DB_PATH: db, CLAUDE_PROJECT_DIR: dir,
      RUFLO_NO_SKILLS_SH: '1', CLAUDE_FLOW_HOOKS_ENABLED: 'false' };
    for (const [k, v] of Object.entries(process.env)) {
      if (!/^(CLAUDE|ANTHROPIC|RUFLO|CLAUDE_FLOW)/.test(k) && !(k in env)) env[k] = v;
    }
    const p = track(spawn(bin, args, { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] }));
    let out = '', err = '';
    const t = setTimeout(() => { stopProc(p); reject(new Error('ruflo vaxt aşımı')); }, timeoutMs);
    p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (err += d));
    p.on('error', e => { clearTimeout(t); reject(e); });
    p.on('close', code => { clearTimeout(t); code === 0 ? resolve(out) : reject(new Error((err || out).trim().split('\n').pop() || `ruflo kod ${code}`)); });
  });

  const ns = id => `ofis-${id}`;
  const jsonl = id => path.join(dir, `${id}.jsonl`);
  const cfgFile = path.join(dir, '.claude-flow', 'embeddings.json');

  // Model faylları bir dəfə yüklənir. Ruflo 32-bit model.onnx (470 MB) axtarır; 8-bit variantı həmin adla bağlayırıq,
  // yoxsa hər Ruflo çağırışı böyük faylı yenidən yükləməyə başlayır və vaxt limitinə düşür.
  async function ensureModel() {
    if (!model.passage) return; // standart model Ruflo-nun öz paketindədir
    const base = path.join(cacheDir(), model.id);
    const full = path.join(base, 'onnx', 'model.onnx');
    if (existsSync(full)) return;
    await mkdir(path.join(base, 'onnx'), { recursive: true });
    for (const f of MODEL_FILES) {
      const dest = path.join(base, f);
      if (existsSync(dest)) continue;
      const r = await fetch(`${HF}/${model.id}/resolve/main/${f}`);
      if (!r.ok) throw new Error(`model yüklənmədi: ${f} (${r.status})`);
      const tmp = `${dest}.yuklenir`;
      await writeFile(tmp, Buffer.from(await r.arrayBuffer()));
      await rename(tmp, dest);
    }
    await link(path.join(base, 'onnx', 'model_quantized.onnx'), full).catch(async e => { if (e.code !== 'EEXIST') throw e; });
  }

  // Baza başqa modellə qurulubsa (və ya konfiqurasiya yoxdursa), köhnə vektorlar yeni modellə uyğun gəlmir:
  // bazanı kənara qoyub bütün xatirələri JSONL-dən yenidən yazırıq.
  async function ensureStore() {
    let cfg = null; try { cfg = JSON.parse(await readFile(cfgFile, 'utf8')); } catch {}
    if (cfg?.model === model.id) return false;
    await mkdir(path.dirname(cfgFile), { recursive: true });
    const old = (await readdir(dir)).filter(f => f.startsWith('ofis.db'));
    const stamp = Date.now();
    for (const f of old) await rename(path.join(dir, f), path.join(dir, `kohne-${stamp}-${f}`));
    await writeFile(cfgFile, JSON.stringify({ model: model.id, dimension: 384, hyperbolic: { enabled: false } }, null, 2));
    return old.length > 0;
  }

  // Növbəyə qoyur; uğurda id Ruflo-da bilinənlərə yazılır. Qaytarır: Promise<boolean> (uğur).
  function store(agentId, item) {
    const id = item.id || String(item.t);
    const p = queue.then(() => run(['memory', 'store', '-k', `${agentId}-${id}`, '--value', model.passage + item.text,
      '-n', ns(agentId), '--path', db, '--tags', item.kind, '--provenance', 'agent_output'], 120000))
      .then(() => { rfMark(agentId, id, true); return true; }, e => { ruflo.lastError = e.message; return false; });
    queue = p;
    return p;
  }

  // ---- Ruflo-da olduğu bilinən id-lər: <id>.rf.json = { ids, at, sync } (tmp+rename, korlanmış fayl = "naməlum") ----
  // sync=false: fayl yoxdur / korlanıb / köhnə versiyadan qalıb; ilk backfill Ruflo-dan soruşur (və ya hamısını yenidən yazır).
  const rfs = new Map(), rfDirty = new Set(), rfFile = id => path.join(dir, `${id}.rf.json`);
  function rfState(agentId) {
    if (!rfs.has(agentId)) {
      let j = null; try { j = JSON.parse(readFileSync(rfFile(agentId), 'utf8')); } catch {}
      const ok = j && Array.isArray(j.ids);
      rfs.set(agentId, { ids: new Set(ok ? j.ids.map(String) : []), sync: !!(ok && j.sync), stale: new Set(ok && Array.isArray(j.stale) ? j.stale.map(String) : []) });
    }
    return rfs.get(agentId);
  }
  let rfTimer = null;
  const writeRf = async id => {
    const st = rfState(id), f = rfFile(id), tmp = `${f}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify({ ids: [...st.ids], at: Date.now(), sync: st.sync, stale: [...st.stale] })); await rename(tmp, f);
  };
  function rfSave(agentId) {
    rfDirty.add(agentId);
    if (!rfTimer) { rfTimer = setTimeout(() => { rfTimer = null; rfSaveNow().catch(() => {}); }, 300); rfTimer.unref?.(); }
  }
  async function rfSaveNow() { clearTimeout(rfTimer); rfTimer = null; for (const id of [...rfDirty]) { rfDirty.delete(id); await writeRf(id).catch(() => {}); } }
  function rfMark(agentId, id, present) {
    const st = rfState(agentId);
    if (present) st.stale.delete(id);
    if (present ? st.ids.has(id) : !st.ids.delete(id)) return rfSave(agentId);
    if (present) st.ids.add(id);
    rfSave(agentId);
  }
  // stale: Ruflo-da köhnə mətnlə qalıb; siyahıdan (reconcile) "var" çıxsa da yenidən yazılmalıdır.
  const rfStale = (agentId, id) => { rfMark(agentId, id, false); rfState(agentId).stale.add(id); rfSave(agentId); };
  // Baza sıfırlandı/yenidən quruldu: əvvəlki id siyahıları yalandır.
  async function rfReset() {
    for (const id of await liveAgents()) { rfs.set(id, { ids: new Set(), sync: false, stale: new Set() }); await writeRf(id).catch(() => {}); }
  }

  // Canlı JSONL-lər (arxiv faylları <id>.arxiv.jsonl sayılmır).
  const liveAgents = async () => (await readdir(dir).catch(() => [])).filter(f => f.endsWith('.jsonl') && !f.endsWith('.arxiv.jsonl')).map(f => f.slice(0, -6));

  async function init() {
    await mkdir(dir, { recursive: true });
    if (!ruflo.available) return;
    // Model yüklənənə qədər server gözləmir: xatirələr JSONL-ə yazılır, axtarış boş qaytarır.
    ruflo.lastError = 'model hazırlanır';
    (async () => {
      await ensureModel();
      const hadDb = (await readdir(dir)).some(f => f.startsWith('ofis.db'));
      const rebuilt = await ensureStore();
      if (rebuilt || !hadDb) await rfReset();
      ruflo.ready = true; ruflo.lastError = '';
      if (rebuilt) {
        const all = [];
        for (const id of await liveAgents()) for (const item of await readAll(id)) all.push(store(id, item));
        await Promise.all(all);
      }
      startBackfill();
    })().catch(e => { ruflo.lastError = e.message; });
  }

  // Oxunuş keşi: agent → { sig: mtime+ölçü+inode, items }. Bu modul yazanda silinir, kənardan dəyişəndə imza fərqlənir.
  const cache = new Map();
  async function readAll(agentId) {
    let st; try { st = await stat(jsonl(agentId)); } catch { cache.delete(agentId); return []; }
    const sig = `${st.mtimeMs}:${st.size}:${st.ino}`, c = cache.get(agentId);
    if (c && c.sig === sig) return c.items;
    let raw; try { raw = await readFile(jsonl(agentId), 'utf8'); } catch { cache.delete(agentId); return []; }
    const out = [];
    for (const l of raw.split('\n')) { // korlanmış sətir (məs. çökmə anında yarımçıq yazı) yalnız özünü atır, qalan yaddaş qalır
      if (!l.trim()) continue;
      try { const x = JSON.parse(l); x.id ||= String(x.t); x.cls ||= classify(x.kind, x.text); x.imp ||= importanceOf(x.kind, x.text); out.push(x); } catch {}
    }
    cache.set(agentId, { sig, items: out });
    return out;
  }

  // Agent üzrə yazma növbəsi: oxu-qərar-yaz addımları üst-üstə düşməsin.
  const locks = new Map();
  function locked(agentId, fn) {
    const run = (locks.get(agentId) || Promise.resolve()).then(fn);
    locks.set(agentId, run.catch(() => {}));
    return run;
  }

  // JSONL-i atomik yenidən yaz: fn(obj) → undefined (olduğu kimi qalır, xam sətir saxlanır), null (sil) və ya yeni obyekt.
  // Oxunmayan (korlanmış) sətirlər toxunulmadan qalır. extra: sonuna əlavə olunacaq obyektlər.
  async function rewrite(agentId, fn, extra = []) {
    let raw = ''; try { raw = await readFile(jsonl(agentId), 'utf8'); } catch {}
    const out = [];
    for (const l of raw.split('\n')) {
      if (!l.trim()) continue;
      let x; try { x = JSON.parse(l); if (!x || typeof x !== 'object') throw 0; } catch { out.push(l); continue; }
      x.id ||= String(x.t);
      const r = fn(x);
      if (r === undefined) out.push(l); else if (r) out.push(JSON.stringify(r));
    }
    for (const e of extra) out.push(JSON.stringify(e));
    const f = jsonl(agentId), tmp = `${f}.${process.pid}.tmp`;
    await writeFile(tmp, out.length ? out.join('\n') + '\n' : '');
    await rename(tmp, f);
    cache.delete(agentId);
  }

  // Meta: əhəmiyyət cəmi və son əks etdirmə (<id>.meta.json, tmp+rename).
  const metas = new Map(), metaFile = id => path.join(dir, `${id}.meta.json`);
  function meta(agentId) {
    if (!metas.has(agentId)) {
      let m = {}; try { m = JSON.parse(readFileSync(metaFile(agentId), 'utf8')); } catch {}
      metas.set(agentId, { impSum: Number(m.impSum) || 0, lastReflect: Number(m.lastReflect) || 0 });
    }
    return metas.get(agentId);
  }
  async function saveMeta(agentId) {
    const f = metaFile(agentId), tmp = `${f}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(meta(agentId))); await rename(tmp, f);
  }

  // Möhkəmlik vəziyyəti: id → { s: möhkəmlik (gün), seen: son yada düşmə, hits: neçə dəfə, forgotten }.
  const guc = new Map(), gucFile = id => path.join(dir, `${id}.guc.json`), dirty = new Set();
  async function strengths(agentId) {
    if (!guc.has(agentId)) {
      let m = {}; try { m = JSON.parse(await readFile(gucFile(agentId), 'utf8')); } catch {}
      guc.set(agentId, m);
    }
    return guc.get(agentId);
  }
  // Yarımçıq fayl qalmasın: əvvəl müvəqqəti fayla, sonra rename.
  const writeGuc = async id => { const f = gucFile(id), tmp = `${f}.${process.pid}.tmp`; await writeFile(tmp, JSON.stringify(guc.get(id))); await rename(tmp, f); };
  let saveTimer = null;
  function markDirty(agentId) {
    dirty.add(agentId);
    saveTimer ||= setTimeout(async () => {
      saveTimer = null;
      for (const id of [...dirty]) { dirty.delete(id); await writeGuc(id).catch(() => {}); }
    }, 300);
  }
  async function saveNow() { clearTimeout(saveTimer); saveTimer = null; for (const id of [...dirty]) { dirty.delete(id); await writeGuc(id).catch(() => {}); } }

  // Xatirə yada düşdü: möhkəmlik artır, unutma saatı sıfırlanır. İş xatirələri onsuz da solmur.
  async function touch(agentId, items) {
    const st = await strengths(agentId), t = now();
    for (const it of items) {
      if (it.cls === 'is') continue;
      const cur = st[it.id] || { s: initialStrength(it.cls), hits: 0 };
      if (cur.forgotten) continue;
      st[it.id] = { s: Number(reinforce(cur.s, cur.hits).toFixed(2)), seen: t, hits: cur.hits + 1 };
    }
    markDirty(agentId);
  }

  // Bütün xatirələr indiki görünüşü ilə (Rəhbərin paneli üçün; unudulanlar da daxil).
  async function list(agentId) {
    const st = await strengths(agentId), t = now();
    return (await readAll(agentId)).map(x => view(x, st[x.id], t));
  }

  // Ruflo-dan sil (ən yaxşı cəhd: xəta atmır).
  function rufloDelete(agentId, id) {
    if (ruflo.available && ruflo.ready) {
      queue = queue.then(() => run(['memory', 'delete', '-k', `${agentId}-${id}`, '-n', ns(agentId), '--path', db, '-f'], 30000))
        .then(() => rfMark(agentId, id, false), () => {});
    }
  }

  // Unudulmuş xatirələri qeyd et və Ruflo-dan sil: artıq axtarışda çıxmasınlar.
  async function sweep() {
    let forgotten = 0;
    for (const agentId of await liveAgents()) {
      const st = await strengths(agentId);
      for (const v of await list(agentId)) {
        if (v.stage !== 'unudulub' || st[v.id]?.forgotten) continue;
        st[v.id] = { ...(st[v.id] || { s: initialStrength(v.cls), hits: 0 }), forgotten: true };
        forgotten++; markDirty(agentId);
        rufloDelete(agentId, v.id);
      }
    }
    await saveNow();
    return forgotten;
  }

  // ---- Yazma ----
  const NO_UPDATE = new Set(['qayda', 'heyet']); // Rəhbərin iradı və kadr hadisələri: oxşar mətn başqa adama/qaydaya aid ola bilər, üstünə yazılmır
  let dirReady = false;
  async function append(agentId, item) {
    if (!dirReady) { await mkdir(dir, { recursive: true }); dirReady = true; }
    await appendFile(jsonl(agentId), JSON.stringify(item) + '\n');
    cache.delete(agentId);
    if (ruflo.available && ruflo.ready) store(agentId, item);
  }
  async function addImp(agentId, kind, imp) {
    if (kind === 'dusunce' || kind === 'bilik') return; // əks etdirmə özü əks etdirməni tətikləməsin
    meta(agentId).impSum += imp; await saveMeta(agentId).catch(() => {});
  }

  // Yeni xatirə: oxşar varsa noop / update, yoxsa add. Heç vaxt rədd etmir; yazma xətasında { op: 'error', item: null }.
  // opts: { importance: 1..10, mood: 0..1, dedupe: false }
  function write(agentId, text, kind = 'qeyd', opts = {}) {
    return locked(agentId, async () => {
      try {
        const t = now();
        const clean = String(text).replace(/\s+/g, ' ').trim().slice(0, kind === 'bilik' ? 900 : 600);
        const cls = classify(kind, clean);
        const imp = clampImp(opts.importance ?? importanceOf(kind, clean));
        const items = await readAll(agentId);
        if (opts.dedupe !== false && clean) {
          let best = null, bs = 0, seen = 0;
          for (let i = items.length - 1; i >= 0 && seen < 40; i--) {
            if (items[i].kind !== kind) continue;
            seen++;
            const sc = jaccard(clean, items[i].text);
            if (sc > bs) { bs = sc; best = items[i]; }
          }
          const strict = NO_UPDATE.has(kind);
          let op = null;
          if (best) {
            if (strict) op = bs >= 0.97 ? 'noop' : null;
            else if (bs >= 0.85) op = kind === 'sosial' && best.text !== clean ? 'update' : 'noop'; // sosial: yalnız eyni mətn noop
            else if (bs >= 0.6) op = 'update';
          }
          if (op) {
            const st = await strengths(agentId);
            const forgotten = view(best, st[best.id], t).stage === 'unudulub'; // unudulmuş xatirə yenidən yazılırsa canlanır
            if (op === 'noop' && !forgotten) { await touch(agentId, [best]); return { op: 'noop', item: { ...best } }; }
            const upd = { ...best, text: clean, t, since: best.since ?? best.t, cls, imp: Math.max(best.imp || 0, imp) };
            await rewrite(agentId, x => (x.id === best.id ? null : undefined), [upd]);
            if (cls !== 'is') {
              const cur = st[best.id] || { s: initialStrength(best.cls), hits: 0 };
              st[best.id] = { s: Number(reinforce(cur.s, cur.hits).toFixed(2)), seen: t, hits: cur.hits + 1 };
              markDirty(agentId);
            }
            if (ruflo.available && ruflo.ready) { rufloDelete(agentId, best.id); store(agentId, upd); }
            else rfStale(agentId, best.id); // Ruflo-dakı köhnə mətn bayatdır: backfill yenisini yazsın
            await addImp(agentId, kind, imp);
            return { op: 'update', item: { ...upd } };
          }
        }
        const item = { t, id: `${t}-${seq++}`, kind, cls, imp, text: clean };
        if (Number.isFinite(Number(opts.mood))) item.mood = Number(Math.min(1, Math.max(0, Number(opts.mood))).toFixed(2));
        await append(agentId, item);
        const f = moodFactor(opts.mood);
        if (cls !== 'is' && f > 1) {
          (await strengths(agentId))[item.id] = { s: Number((initialStrength(cls) * f).toFixed(2)), seen: t, hits: 0 };
          markDirty(agentId);
        }
        await addImp(agentId, kind, imp);
        return { op: 'add', item: { ...item } };
      } catch (e) { return { op: 'error', item: null, error: e.message }; }
    });
  }

  // Köhnə imza: xatirə yaz (gözləmək lazım deyil). Model hələ hazır deyilsə, yalnız JSONL-ə yazılır;
  // yenidən qurulma zamanı Ruflo-ya da köçürülür.
  function remember(agentId, text, kind = 'qeyd', opts = {}) {
    return write(agentId, text, kind, opts).then(() => {});
  }

  // ---- Əks etdirmə ----
  const reflectionDue = (agentId, threshold = 40) => meta(agentId).impSum >= threshold;
  const metaOf = agentId => ({ ...meta(agentId) });

  // summarize(items, 'dusunce') → qısa Azərbaycan mətni. Xəta və ya boş cavabda null (heç nə sıfırlanmır).
  async function reflect(agentId, summarize) {
    try {
      const t0 = now(), m = meta(agentId), snap = m.impSum, since = m.lastReflect;
      const fresh = (await readAll(agentId)).filter(x => x.t > since && x.kind !== 'dusunce' && x.kind !== 'bilik');
      if (!fresh.length) return null;
      const order = new Map(fresh.map((x, i) => [x.id, i]));
      const picked = [...fresh].sort((a, b) => b.imp - a.imp || order.get(b.id) - order.get(a.id)).slice(0, 30)
        .sort((a, b) => order.get(a.id) - order.get(b.id)).map(x => ({ ...x }));
      const out = await summarize(picked, 'dusunce');
      const text = typeof out === 'string' ? out.replace(/\s+/g, ' ').trim().slice(0, 600) : '';
      if (!text) return null;
      const r = await write(agentId, text, 'dusunce', { importance: 8 });
      if (!r.item) return null;
      await locked(agentId, async () => { m.impSum = Math.max(0, m.impSum - snap); m.lastReflect = t0; await saveMeta(agentId).catch(() => {}); });
      return r.item;
    } catch { return null; }
  }

  // ---- Gecə ümumiləşdirməsi ----
  const PROTECTED = new Set(['qayda', 'dusunce', 'bilik']);
  // Köhnə (minAgeDays-dən köhnə, ən yeni keepRecent iş xatirəsindən kənar) iş xatirələri → "bilik" qeydləri; əsillər arxivə köçür.
  async function consolidate(agentId, summarize, { minAgeDays = 14, keepRecent = 60 } = {}) {
    const res = { batches: 0, archived: 0, failed: 0, notes: [] };
    try {
      const cutoff = now() - minAgeDays * DAY;
      const eligible = (await readAll(agentId)).filter(x => x.cls === 'is' && !PROTECTED.has(x.kind)).sort((a, b) => a.t - b.t);
      const old = eligible.slice(0, Math.max(0, eligible.length - keepRecent)).filter(x => x.t < cutoff);
      const batches = []; for (let i = 0; i < old.length; i += 25) batches.push(old.slice(i, i + 25));
      const done = [];
      for (const batch of batches) { // LLM çağırışı kilidin xaricindədir: bu arada yazmalar gözləmir
        try {
          const out = await summarize(batch.map(x => ({ ...x })), 'bilik');
          const note = typeof out === 'string' ? out.replace(/\s+/g, ' ').trim().slice(0, 700) : '';
          if (note) done.push({ batch, note }); else res.failed++;
        } catch { res.failed++; }
      }
      if (!done.length) return res;
      await locked(agentId, async () => {
        const live = new Map((await readAll(agentId)).map(x => [x.id, x]));
        const gone = new Set(), arch = [], t = now();
        for (const { batch, note } of done) {
          // bu arada dəyişən (update) və ya silinən xatirələrə toxunmuruq
          const same = batch.filter(x => live.get(x.id)?.t === x.t && live.get(x.id)?.text === x.text);
          if (!same.length) continue;
          const item = { t, id: `${t}-${seq++}`, kind: 'bilik', cls: 'is', imp: 9, n: same.length, span: [same[0].t, same[same.length - 1].t],
            text: note.startsWith('Ümumiləşmiş bilik:') ? note : `Ümumiləşmiş bilik: ${note}` };
          await append(agentId, item);
          for (const x of same) { gone.add(x.id); arch.push({ ...live.get(x.id), arxivT: t, bilik: item.id }); }
          res.notes.push({ ...item }); res.batches++;
        }
        if (!gone.size) return;
        await appendFile(path.join(dir, `${agentId}.arxiv.jsonl`), arch.map(x => JSON.stringify(x)).join('\n') + '\n'); // əvvəl arxiv, sonra canlıdan çıxar
        await rewrite(agentId, x => (gone.has(x.id) ? null : undefined));
        const st = await strengths(agentId);
        for (const id of gone) { delete st[id]; rufloDelete(agentId, id); }
        markDirty(agentId);
        res.archived = gone.size;
      });
      return res;
    } catch { return res; }
  }

  // Arxivə köçürülmüş xatirələr (yalnız oxumaq üçün).
  async function archived(agentId) {
    let raw; try { raw = await readFile(path.join(dir, `${agentId}.arxiv.jsonl`), 'utf8'); } catch { return []; }
    const out = []; for (const l of raw.split('\n')) { if (!l.trim()) continue; try { out.push(JSON.parse(l)); } catch {} }
    return out;
  }

  // Promptda yer: n-in yarısına qədər (ən çoxu 3) ən yeni bilik/düşüncə qeydləri qabağa çəkilir (yığcamdırlar və köhnə olsalar da dəyərlidir),
  // qalanı ən yeni xatirələrdir. Nəticə köhnədən yeniyə.
  function pickRanked(arr, n) {
    if (n <= 0 || !arr.length) return [];
    const chosen = new Set(), pin = i => arr[i].kind === 'bilik' || arr[i].kind === 'dusunce';
    const cap = Math.min(3, Math.ceil(n / 2));
    for (let i = arr.length - 1; i >= 0 && chosen.size < cap; i--) if (pin(i)) chosen.add(i);
    for (let i = arr.length - 1; i >= 0 && chosen.size < n; i--) chosen.add(i);
    return [...chosen].sort((a, b) => a - b).map(i => arr[i]);
  }
  async function recent(agentId, n = 8) { return pickRanked(await readAll(agentId), n).map(x => ({ ...x })); }
  async function count(agentId) { return (await readAll(agentId)).length; }
  // Promptda yada düşənlər: son xatirələrdən unudulmayanlar, dumanlıların yalnız ümumi məzmunu.
  async function vivid(agentId, n = 8) { return pickRanked((await list(agentId)).filter(v => v.stage !== 'unudulub'), n); }

  // Mövzuya uyğun xatirələr (Ruflo semantik axtarışı), tam mətnlə. Alınmasa — boş siyahı.
  // e5-in balları sıxdır (adətən 0.75–0.9), ona görə sabit hədd yox, ən yaxşı nəticəyə nisbət işlədirik.
  async function recall(agentId, query, n = 4) {
    if (!ruflo.available || !ruflo.ready || !query) return [];
    try {
      const out = await run(['memory', 'search', '-q', model.query + String(query).slice(0, 200), '-n', ns(agentId), '--path', db,
        '-l', String(n), '--format', 'json'], 20000);
      const j = JSON.parse(out.slice(out.indexOf('{')));
      const res = j.results || [];
      if (!res.length) return [];
      const top = res[0].score, floor = model.passage ? Math.max(0.78, top - 0.02) : 0.35;
      const byId = new Map((await list(agentId)).map(v => [v.id, v]));
      const found = res.filter(r => r.score >= floor).map(r => byId.get(String(r.key).slice(agentId.length + 1))).filter(v => v && v.stage !== 'unudulub');
      await touch(agentId, found);
      return found;
    } catch (e) { ruflo.lastError = e.message; return []; }
  }

  // ---- Köçürmə (backfill): JSONL-də olub Ruflo-da olmayan canlı xatirələri Ruflo-ya yaz ----
  // Canlı = arxivlənməyib (JSONL-də var) və unudulmayıb; boş mətn Ruflo-ya yazılmır.
  async function pendingOf(agentId) {
    const st = await strengths(agentId), rf = rfState(agentId);
    return (await readAll(agentId)).filter(x => x.text && !st[x.id]?.forgotten && !rf.ids.has(x.id));
  }
  // .rf.json yoxdursa: Ruflo-nun öz siyahısından soruş (`memory list`); alınmasa hamısı "yoxdur" sayılır (store upsert-dir, təkrar zərərsizdir).
  async function reconcile(agentId) {
    const rf = rfState(agentId);
    try {
      const out = await run(['memory', 'list', '-n', ns(agentId), '--path', db, '-l', '100000', '--format', 'json'], 60000);
      const keys = new Set(), pre = `${agentId}-`, walk = v => {
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === 'object') { if (typeof v.key === 'string' && v.key.startsWith(pre)) keys.add(v.key.slice(pre.length)); Object.values(v).forEach(walk); }
      };
      const i = out.search(/[[{]/); walk(JSON.parse(out.slice(i < 0 ? 0 : i)));
      for (const x of await readAll(agentId)) if (keys.has(x.id) && !rf.stale.has(x.id)) rf.ids.add(x.id);
      rf.sync = true; rfSave(agentId);
    } catch { /* siyahı alınmadı: hamısı yenidən yazılacaq */ }
  }
  let bfRun = null, bfTimer = null;
  function backfill({ limit = 200, waitMs = 30000 } = {}) {
    return bfRun ||= doBackfill(Math.max(0, Math.floor(+limit) || 0), waitMs).finally(() => { bfRun = null; });
  }
  async function doBackfill(limit, waitMs) {
    const res = { stored: 0, remaining: 0, failed: 0 }, bf = ruflo.backfill;
    const count = async () => { let n = 0; for (const id of await liveAgents()) n += (await pendingOf(id)).length; return n; };
    try {
      if (!ruflo.available) return res;
      for (const end = Date.now() + waitMs; !ruflo.ready && Date.now() < end; await new Promise(r => setTimeout(r, 100)));
      if (!ruflo.ready) res.remaining = await count();
      else await copyAll();
    } catch (e) { ruflo.lastError = e.message; try { res.remaining = await count(); } catch {} }
    bf.remaining = res.remaining; bf.stored += res.stored; bf.at = Date.now();
    return res;
    async function copyAll() {
      let streak = 0; // ardıcıl xəta: Ruflo çöküb, qalanını növbəti dövrə saxla
      for (const agentId of await liveAgents()) {
        if (res.stored + res.failed >= limit || streak >= 3) break;
        let todo = await pendingOf(agentId);
        if (todo.length && !rfState(agentId).sync) { await reconcile(agentId); todo = await pendingOf(agentId); }
        for (const item of todo) {
          if (res.stored + res.failed >= limit || streak >= 3 || !ruflo.ready) break;
          const cur = (await readAll(agentId)).find(x => x.id === item.id); // bu arada dəyişib/silinibsə toxunma
          if (!cur || cur.text !== item.text || (await strengths(agentId))[item.id]?.forgotten) continue;
          if (await store(agentId, cur)) { res.stored++; streak = 0; } else { res.failed++; streak++; }
        }
        if (!(await pendingOf(agentId)).length && !rfState(agentId).sync) { rfState(agentId).sync = true; rfSave(agentId); }
      }
      await rfSaveNow();
      res.remaining = await count();
    }
  }
  // Ruflo hazır olanda bir dəfə, sonra hər BACKFILL_MS-də (unref: prosesi saxlamır). Sonradan yaranan boşluqlar da (Ruflo xətası) tutulur.
  function startBackfill() {
    if (bfTimer) return;
    bfTimer = setInterval(() => { backfill({ waitMs: 0 }).catch(() => {}); }, BACKFILL_MS); // nəyin köçürüləcəyi yoxdursa Ruflo çağırılmır
    bfTimer.unref?.();
    backfill({ waitMs: 0 }).catch(() => {});
  }

  // Növbədəki bütün yazmalar bitənə qədər gözlə (test və bağlanış üçün).
  const flush = async () => { await queue; await saveNow(); await rfSaveNow(); };
  // Model və baza hazır olana qədər gözlə (test üçün).
  async function whenReady(ms = 300000) {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 300)))
      if (ruflo.ready || (ruflo.lastError && ruflo.lastError !== 'model hazırlanır')) break;
    return ruflo.ready;
  }

  return { init, remember, write, recent, vivid, list, recall, count, sweep, touch, flush, whenReady, reflectionDue, reflect, metaOf, consolidate, archived, backfill, ruflo, dir };
}
