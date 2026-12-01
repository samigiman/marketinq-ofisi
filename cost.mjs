// Xərc qeydi və gündəlik limit.
// Hər `claude` çağırışının nəticə hadisəsində total_cost_usd və usage olur: burada qeyd olunur (xerc.jsonl, bir sətir bir çağırış).
// İki ayrı kvota: iş (söhbət, tapşırıq, kampaniya, komanda, arxiv) və Ulduzgram (işçilərin öz-özünə yazdıqları).
// Sosial kvota dolsa şəbəkə şablon mətnə keçir, real işlər dayanmır; iş kvotası dolsa yeni işlər 429 alır.
// Qiymət CLI-dən gəlmirsə (köhnə versiya) usd null yazılır və limit işləmir; bu "naməlum" kimi sayılır və paneldə görünür.
import { appendFile, readFile } from 'node:fs/promises';

const SOCIAL = new Set(['social']);
export const dayOf = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const num = v => (Number.isFinite(+v) && v !== null && v !== '' ? +v : null);
const round = x => Math.round(x * 10000) / 10000;

export function createCost({ file, dailyUsd = 10, socialUsd = 1, now = () => Date.now() }) {
  const days = new Map(); // gün → { total, unknown, bySource, byAgent, calls }
  const day = d => { let x = days.get(d); if (!x) days.set(d, (x = { total: 0, unknown: 0, calls: 0, bySource: {}, byAgent: {} })); return x; };
  const add = r => {
    const x = day(r.day); x.calls++;
    if (r.usd == null) { x.unknown++; return; }
    x.total += r.usd;
    x.bySource[r.source] = (x.bySource[r.source] || 0) + r.usd;
    if (r.agentId) x.byAgent[r.agentId] = (x.byAgent[r.agentId] || 0) + r.usd;
  };

  // Əvvəlki qeydlər: korlanmış sətir yalnız özünü atır.
  const ready = (async () => {
    let raw = ''; try { raw = await readFile(file, 'utf8'); } catch { return; }
    for (const l of raw.split('\n')) { if (!l.trim()) continue; try { const r = JSON.parse(l); if (r.day) add(r); } catch {} }
  })();

  // pool: sosial kvota ayrıdır, qalan hər şey iş kvotasından.
  const poolOf = source => (SOCIAL.has(source) ? 'social' : 'work');
  const limitOf = pool => (pool === 'social' ? socialUsd : dailyUsd);
  const spent = pool => {
    const x = days.get(dayOf(now())); if (!x) return 0;
    return Object.entries(x.bySource).reduce((s, [src, v]) => s + (poolOf(src) === pool ? v : 0), 0);
  };

  let writing = Promise.resolve();
  const flush = () => writing;

  async function record({ source, agentId = null, jobId = null, model = null, provider = null, usd, usage = null, turns = null }) {
    await ready;
    const t = now();
    const r = { t, day: dayOf(t), source, agentId, jobId, model, provider, usd: num(usd) == null ? null : round(+usd),
      inTok: num(usage?.input_tokens), outTok: num(usage?.output_tokens), cacheTok: num(usage?.cache_read_input_tokens), turns: num(turns) };
    add(r);
    writing = writing.then(() => appendFile(file, JSON.stringify(r) + '\n')).catch(() => {}); // növbə ilə: sətir sırası pozulmur; yazılmasa da yaddaşdakı say qalır
    return r;
  }

  // Yeni çağırışa icazə varmı? limit 0 və ya mənfi = söndürülüb.
  function check(source) {
    const pool = poolOf(source), lim = limitOf(pool), used = spent(pool);
    if (!(lim > 0)) return { ok: true, pool, used: round(used), limit: 0 };
    return { ok: used < lim, pool, used: round(used), limit: lim };
  }

  function summary(n = 7) {
    const today = days.get(dayOf(now())) || { total: 0, unknown: 0, calls: 0, bySource: {}, byAgent: {} };
    const round2 = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)]).sort((a, b) => b[1] - a[1]));
    const recent = [...days.keys()].sort().slice(-n).map(d => ({ day: d, total: round(days.get(d).total), calls: days.get(d).calls }));
    return {
      day: dayOf(now()),
      limits: { work: dailyUsd, social: socialUsd },
      used: { work: round(spent('work')), social: round(spent('social')) },
      today: { total: round(today.total), calls: today.calls, unknown: today.unknown, bySource: round2(today.bySource), byAgent: round2(today.byAgent) },
      recent,
    };
  }

  return { record, check, summary, ready, flush };
}
