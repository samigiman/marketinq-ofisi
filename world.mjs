// Öz dünyası: işçilər ofisin ətrafında yeni məkanlar təklif edir, araşdırır və tikir.
// Bu modul vəziyyəti saxlayır və qaydaları tətbiq edir; araşdırmanın özü (model çağırışı, işçinin kompüteri) server.mjs-dədir
// və `research(item)` kimi verilir. Kataloq public/world-catalog.js-dədir: brauzer eyni faylla çəkir.
//
// Həyat dövrü: proposed → (accept) researching → building → built → (demolish) demolished; proposed → rejected.
// Qaydalar: eyni anda bir tikinti; gündə ən çox `dailyCap` qəbul (0 = limitsiz); bina sayı sahə sayından çox ola bilməz;
// araşdırma etibarsız spesifikasiya qaytarsa kataloq standartı tikilir və bu açıq qeyd olunur (fallback).
// Fayl: outputs/dunya.json, müvəqqəti fayl + rename ilə yazılır (yarımçıq yazı köhnə vəziyyəti pozmur).
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { PLOTS, SIZES, TYPES, typeOf, plotOf, fits, validateSpec, defaultSpec, cleanText, offWorld, buildIntent } from './public/world-catalog.js';

const DAY_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baku' });
const ACTIVE = new Set(['researching', 'building', 'built']);
const RUNNING = new Set(['researching', 'building']);
const fail = (message, code = 400) => Object.assign(new Error(message), { code });

export function createWorld({ file, now = () => Date.now(), dailyCap = 2, buildMs = 6000, pendingCap = 6, emit = () => {}, research, pickBuilder = () => null, names = id => id }) {
  let items = [], seq = 0, writing = Promise.resolve();
  const runs = new Map(); // id → gedən tikinti (yaddaşda, fayla yazılmır)
  const ready = (async () => {
    let raw = null;
    try { raw = JSON.parse(await readFile(file, 'utf8')); } catch { return; }
    items = (Array.isArray(raw?.items) ? raw.items : []).filter(x => x && typeof x.id === 'string' && typeOf(x.type));
    // Server tikinti ortasında dayanıbsa: yarımçıq iş xəta kimi bağlanır, yoxsa «bir tikinti» kilidi əbədi qalardı.
    let changed = false;
    for (const x of items) if (RUNNING.has(x.status)) {
      Object.assign(x, { status: 'error', error: 'Ofis yenidən başladı, tikinti yarımçıq qaldı', plot: null }); changed = true;
    }
    if (changed) await save();
  })();
  function save() {
    const data = JSON.stringify({ version: 1, items }, null, 1);
    const next = writing.then(async () => {
      await mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, data); await rename(tmp, file);
    });
    writing = next.catch(() => {});
    return next;
  }
  const byId = id => items.find(x => x.id === id) || null;
  const view = x => {
    const { id, type, status, agentId, by, text, plot, spec, brief, fallback, error, ideaId, createdAt, acceptedAt, buildingAt, builtAt, renamedAt } = x;
    return { id, type, status, agentId, by, text, plot, spec, brief, fallback, error, ideaId, createdAt, acceptedAt, buildingAt, builtAt, renamedAt,
      ...(status === 'building' ? { buildMs } : {}) };
  };
  const occupied = () => new Set(items.filter(x => ACTIVE.has(x.status) && x.plot).map(x => x.plot));
  const running = () => items.find(x => RUNNING.has(x.status)) || null;
  const today = () => DAY_FMT.format(now());
  const usedToday = () => items.filter(x => x.acceptedAt && DAY_FMT.format(x.acceptedAt) === today()).length;
  // Sahə seçimi: istənilən sahə boşdursa və sığırsa o; yoxsa növün ölçüsünə ən yaxın boş sahə.
  function freePlot(typeId, want = null) {
    const type = typeOf(typeId), used = occupied();
    const ok = p => !used.has(p.id) && type.sizes.some(s => fits(s, p));
    const asked = plotOf(want);
    if (asked && ok(asked)) return asked.id;
    const rank = SIZES[type.def.size].rank;
    return PLOTS.filter(ok).sort((a, b) => Math.abs(SIZES[a.size].rank - rank) - Math.abs(SIZES[b.size].rank - rank)
      || (SIZES[a.size].rank >= rank ? 0 : 1) - (SIZES[b.size].rank >= rank ? 0 : 1))[0]?.id || null;
  }
  function changed(x, phase, extra = {}) {
    emit({ phase, item: view(x), agentId: x.agentId, text: x.spec?.name || typeOf(x.type).az, ...extra });
  }

  async function propose({ type: typeIn, text: textIn, agentId = null, by = 'boss', plot = null, ideaId = null } = {}) {
    await ready;
    const text = cleanText(textIn, 300);
    const typeId = typeIn ? (typeOf(typeIn) ? typeIn : null) : buildIntent(`tik ${text}`);
    if (typeIn && !typeId) throw fail('Bu növ məkan kataloqda yoxdur');
    if (!typeId) throw fail('Hansı məkanı tikmək istədiyinizi seçin (məsələn, kafe, podkast studiyası, park)');
    if (offWorld(text)) throw fail('Təklif ofisin dünyasına uyğun deyil');
    if (items.filter(x => x.status === 'proposed').length >= pendingCap) throw fail('Cavabsız təklif çoxdur: əvvəl onlara baxın', 429);
    if (!freePlot(typeId, plot)) throw fail('Bu ölçüdə boş sahə qalmayıb: əvvəl bir binanı sökün', 409);
    const builder = agentId || pickBuilder(null);
    if (agentId && !pickBuilder(agentId, { check: true })) throw fail('Bu işçi tikinti araşdırması edə bilmir', 409);
    const type = typeOf(typeId);
    const x = { id: `${now().toString(36)}${(seq++).toString(36)}`, type: typeId, status: 'proposed', agentId: builder || null,
      by: by === 'staff' ? 'staff' : 'boss', text: text || `${type.az} tikək`, plot: plotOf(plot) ? plot : null, spec: null, brief: null,
      fallback: null, error: null, ideaId, createdAt: now() };
    items.push(x); await save();
    changed(x, 'proposed');
    return view(x);
  }

  async function accept(id) {
    await ready;
    const x = byId(id);
    if (!x) throw fail('Təklif tapılmadı', 404);
    if (x.status !== 'proposed') throw fail('Bu təklifə artıq cavab verilib', 409);
    const busy = running();
    if (busy) throw fail(`İndi «${busy.spec?.name || typeOf(busy.type).az}» tikilir: bir tikinti bitməmiş digəri başlamır`, 409);
    if (dailyCap > 0 && usedToday() >= dailyCap) throw fail(`Bu gün üçün tikinti limiti dolub (${dailyCap}). WORLD_DAILY ilə dəyişmək olar`, 429);
    const plot = freePlot(x.type, x.plot);
    if (!plot) throw fail('Boş sahə qalmayıb: əvvəl bir binanı sökün', 409);
    const builder = pickBuilder(x.agentId) || null;
    if (!builder) throw fail('Araşdırma üçün boş işçi yoxdur (Claude ilə işləyən işçi lazımdır)', 409);
    Object.assign(x, { status: 'researching', plot, agentId: builder, acceptedAt: now(), error: null });
    await save();
    changed(x, 'researching');
    runs.set(x.id, construct(x).catch(() => {}).finally(() => runs.delete(x.id)));
    return view(x);
  }

  async function construct(x) {
    try {
      let spec = null, fallback = null, out = null;
      try { out = await research(view(x)); }
      catch (e) { fallback = `Araşdırma alınmadı: ${String(e.message || e).slice(0, 140)}`; }
      if (out?.brief) x.brief = out.brief;
      if (out?.spec) {
        const check = validateSpec({ ...out.spec, type: x.type, plot: x.plot }, { plot: x.plot });
        if (check.ok) spec = check.spec;
        else fallback = `Araşdırmanın təklifi kataloqa uyğun gəlmədi (${check.errors.slice(0, 2).join('; ')}), standart layihə tikildi`;
      } else if (out && !out.demo && !fallback) fallback = 'Araşdırmadan layihə gəlmədi, standart layihə tikildi';
      if (!spec) {
        const sameType = items.filter(o => o !== x && o.type === x.type && ACTIVE.has(o.status)).length;
        const base = typeOf(x.type).az;
        spec = defaultSpec(x.type, x.plot, { name: sameType ? `${base} ${sameType + 1}` : base, story: out?.story || '' });
      }
      if (x.status !== 'researching') return; // bu arada sökülüb və ya ləğv edilib
      Object.assign(x, { spec, fallback, status: 'building', buildingAt: now() });
      await save();
      changed(x, 'building', fallback ? { fallback } : {});
      await new Promise(r => { const t = setTimeout(r, buildMs); if (buildMs > 1000) t.unref?.(); }); // qısa gözləmə prosesi açıq saxlamalıdır, uzunu bağlanmağa mane olmasın
      if (x.status !== 'building') return;
      Object.assign(x, { status: 'built', builtAt: now() });
      await save();
      changed(x, 'built');
    } catch (e) {
      Object.assign(x, { status: 'error', error: String(e.message || e).slice(0, 160), plot: null });
      await save().catch(() => {});
      changed(x, 'error', { error: x.error });
    }
  }

  async function reject(id) {
    await ready;
    const x = byId(id);
    if (!x) throw fail('Təklif tapılmadı', 404);
    if (x.status !== 'proposed') throw fail('Bu təklifə artıq cavab verilib', 409);
    Object.assign(x, { status: 'rejected', rejectedAt: now() });
    await save(); changed(x, 'rejected');
    return view(x);
  }
  async function renameItem(id, nameIn) {
    await ready;
    const x = byId(id);
    if (!x) throw fail('Bina tapılmadı', 404);
    if (x.status !== 'built') throw fail('Yalnız tikilmiş binanın adı dəyişir', 409);
    const check = validateSpec({ ...x.spec, name: nameIn }, { plot: x.plot });
    if (!check.ok) throw fail('Ad 2–40 simvol olmalıdır: hərf, rəqəm, boşluq və sadə durğu işarələri');
    x.spec = check.spec; x.renamedAt = now();
    await save(); changed(x, 'renamed');
    return view(x);
  }
  async function demolish(id) {
    await ready;
    const x = byId(id);
    if (!x) throw fail('Bina tapılmadı', 404);
    if (x.status !== 'built' && x.status !== 'error') throw fail('Yalnız tikilmiş binanı sökmək olar', 409);
    Object.assign(x, { status: 'demolished', demolishedAt: now() });
    await save(); changed(x, 'demolished');
    return view(x);
  }
  // Təklif kartı (ideas) ilə bağ: təşəbbüs təklifi həm Tikinti panelində, həm Təkliflər siyahısında görünür.
  async function linkIdea(id, ideaId) { await ready; const x = byId(id); if (x) { x.ideaId = ideaId; await save(); } }

  async function state() {
    await ready;
    const used = occupied();
    return {
      plots: PLOTS.map(p => ({ ...p, occupant: items.find(x => x.plot === p.id && ACTIVE.has(x.status))?.id || null, free: !used.has(p.id) })),
      items: items.filter(x => x.status !== 'demolished' && x.status !== 'rejected' && !(x.status === 'error' && now() - (x.acceptedAt || x.createdAt) > 864e5)).map(view),
      types: TYPES.map(t => t.id),
      limits: { daily: dailyCap, usedToday: usedToday(), maxBuildings: PLOTS.length, built: used.size, running: running()?.id || null, buildMs },
    };
  }
  // Personajın dünyası üçün qısa sətir: «Ofisin ətrafındakı məkanlar: …». Boşdursa ''.
  function placesLine(max = 200) {
    const built = items.filter(x => x.status === 'built');
    if (!built.length) return '';
    let line = 'Ofisin ətrafındakı məkanlar: ';
    const parts = built.map(x => `${x.spec.name} (${typeOf(x.type).az.toLocaleLowerCase('az')}, ${names(x.agentId)} tikib)`);
    for (const [i, p] of parts.entries()) {
      const next = (i ? ', ' : '') + p;
      if (line.length + next.length + 1 > max) { line += i ? ' və başqaları' : p.slice(0, max - line.length - 1); break; }
      line += next;
    }
    return line + '.';
  }
  const flush = async () => { await ready; await writing; };
  const get = id => { const x = byId(id); return x ? view(x) : null; };
  const settled = async id => { await runs.get(id); return get(id); };

  return { ready, propose, accept, reject, rename: renameItem, demolish, linkIdea, state, get, placesLine, flush, settled, freePlot };
}
