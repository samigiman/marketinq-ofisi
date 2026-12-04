// Təşəbbüs: işçi bəzən özü Rəhbərə qısa təklif yazır (keçən işi davam etdirmək, gördüyü zəif yeri demək).
// Bu modul yalnız saxlayır və limitləri tətbiq edir; mətni yazmaq (model çağırışı) server.mjs-dədir.
//  - gündə ən çox `maxPerDay` təklif, bir işçidən gündə ən çox `perAgentPerDay`;
//  - cavabsız (yeni) təklif `pendingCap`-dən çox yığılmır: Rəhbər baxmayıbsa yenisi yazılmır;
//  - təkliflər outputs/teklifler.jsonl-də: hər dəyişiklik yeni sətir, eyni id-də sonuncu qalır (çökməyə davamlı, korlanmış sətir atılır).
import { appendFile, readFile } from 'node:fs/promises';

const DAY = 24 * 3600 * 1000;
// Uzun mətn cümlənin sonunda kəsilir; cümlə sonu yoxdursa söz sərhədində və "…" ilə (sözün ortasında yox).
export function clip280(t, max = 280) {
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (end >= max * 0.5) return cut.slice(0, end + 1);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.5 ? cut.slice(0, sp) : cut).replace(/[,;:\s-]+$/, '') + '…';
}
export const STATUSES = ['new', 'accepted', 'dismissed'];

export function createInitiative({ file, now = () => Date.now(), maxPerDay = 3, perAgentPerDay = 1, pendingCap = 5 }) {
  const byId = new Map(); // id → son vəziyyət
  let seq = 0, writing = Promise.resolve();

  const ready = (async () => {
    let raw = ''; try { raw = await readFile(file, 'utf8'); } catch { return; }
    for (const l of raw.split('\n')) {
      if (!l.trim()) continue;
      try { const x = JSON.parse(l); if (x.id && x.agentId && x.text) byId.set(x.id, x); } catch {}
    }
  })();
  // Cavab qaytarılmazdan əvvəl diskə yazılır: server qəfil dayansa da qəbul/saxla itmir.
  const write = idea => (writing = writing.then(() => appendFile(file, JSON.stringify(idea) + '\n')).catch(() => {}));
  const all = () => [...byId.values()].sort((a, b) => b.t - a.t);
  const since = ms => all().filter(x => x.t > now() - ms);

  // Yeni təklif yazmaq olarmı? Səbəb qaytarır ki, jurnalda aydın olsun.
  function canPropose(agentId) {
    if (all().filter(x => x.status === 'new').length >= pendingCap) return { ok: false, reason: 'pending' };
    const day = since(DAY);
    if (day.length >= maxPerDay) return { ok: false, reason: 'daily' };
    if (day.filter(x => x.agentId === agentId).length >= perAgentPerDay) return { ok: false, reason: 'agent' };
    return { ok: true };
  }

  // kind/ref: xüsusi təklif növü (məsələn, 'world' — tikinti təklifi, ref onun id-si); adi təklifdə yoxdur.
  async function add({ agentId, text, basis = null, kind = null, ref = null }) {
    await ready;
    const clean = clip280(String(text || '').replace(/\s+/g, ' ').trim());
    if (!clean) return null;
    const idea = { id: `${now().toString(36)}${(seq++).toString(36)}`, t: now(), agentId, text: clean, basis: basis ? String(basis).slice(0, 160) : undefined, status: 'new',
      ...(kind ? { kind: String(kind), ref: ref ? String(ref) : undefined } : {}) };
    byId.set(idea.id, idea); await write(idea);
    return idea;
  }

  // accept / dismiss yalnız "new" təklif üçün; ikinci dəfə null (server 409 verir).
  async function resolve(id, verdict) {
    await ready;
    const cur = byId.get(id);
    if (!cur || cur.status !== 'new') return null;
    const next = { ...cur, status: verdict === 'accept' ? 'accepted' : 'dismissed', resolvedAt: now() };
    byId.set(id, next); await write(next);
    return next;
  }

  async function list({ status = null, limit = 30 } = {}) {
    await ready;
    return all().filter(x => !status || x.status === status).slice(0, limit);
  }
  const get = id => byId.get(id) || null;
  const flush = () => writing;

  return { ready, add, resolve, list, get, canPropose, flush };
}
