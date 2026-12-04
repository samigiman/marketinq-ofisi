// Xərc qeydi və gündəlik limit.
// Hər `claude` çağırışının nəticə hadisəsində total_cost_usd və usage olur: burada qeyd olunur (xerc.jsonl, bir sətir bir çağırış).
// İki ayrı kvota: iş (söhbət, tapşırıq, kampaniya, komanda, arxiv) və Ulduzgram (işçilərin öz-özünə yazdıqları).
// Sosial kvota dolsa şəbəkə şablon mətnə keçir, real işlər dayanmır; iş kvotası dolsa yeni işlər 429 alır.
// Qiymət CLI-dən gəlmirsə, çağırış məbləğə deyil, ayrıca gündəlik çağırış kvotasına daxil edilir.
import { appendFile, readFile } from 'node:fs/promises';

const SOCIAL = new Set(['social']);
export const dayOf = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const num = v => (Number.isFinite(+v) && v !== null && v !== '' ? +v : null);
const round = x => Math.round(x * 10000) / 10000;

const poolOf = source => (SOCIAL.has(source) ? 'social' : 'work');
const emptyDay = () => ({ total: 0, unknown: 0, calls: 0, bySource: {}, byAgent: {}, agents: new Map(), callPools: { work: 0, social: 0 } });
const emptyUsage = () => ({ calls: 0, pricedCalls: 0, tokenCalls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, usd: 0 });
const tokenCount = n => Number.isSafeInteger(n) && n >= 0 ? n : null;

export function createCost({ file, dailyUsd = 10, socialUsd = 1, dailyCalls = 120, socialCalls = 60,
  runUsd = 1, socialRunUsd = 0.1, now = () => Date.now() }) {
  const days = new Map(); // gün → { total, unknown, bySource, byAgent, calls }
  const reserved = { work: { usd: 0, calls: 0 }, social: { usd: 0, calls: 0 } };
  const day = d => { let x = days.get(d); if (!x) days.set(d, (x = emptyDay())); return x; };
  const add = r => {
    const x = day(r.day); x.calls++; x.callPools[poolOf(r.source)]++;
    if (r.agentId) {
      const a = x.agents.get(r.agentId) || emptyUsage();
      const input = tokenCount(r.inTok), output = tokenCount(r.outTok), cache = tokenCount(r.cacheTok);
      a.calls++;
      if (r.usd != null) { a.pricedCalls++; a.usd += r.usd; }
      if (input != null || output != null || cache != null) a.tokenCalls++;
      a.inputTokens += input ?? 0;
      a.outputTokens += output ?? 0;
      a.cacheReadTokens += cache ?? 0;
      x.agents.set(r.agentId, a);
    }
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
  const limitOf = pool => (pool === 'social' ? socialUsd : dailyUsd);
  const callLimitOf = pool => (pool === 'social' ? socialCalls : dailyCalls);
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
    const pool = poolOf(source), limit = limitOf(pool), callLimit = callLimitOf(pool);
    const used = round(spent(pool));
    const calls = days.get(dayOf(now()))?.callPools[pool] || 0;
    const pending = reserved[pool];
    const freeUsd = limit > 0 ? round(limit - used - pending.usd) : Infinity;
    const reason = freeUsd <= 0 ? 'usd' : callLimit > 0 && calls + pending.calls >= callLimit ? 'calls' : null;
    return { ok: !reason, pool, used, limit, calls, callLimit, reason, freeUsd, pending: pending.calls, reservedUsd: pending.usd };
  }

  // Qiymət təxmini olan çağırışlar üçün məbləğ, hər çağırış üçün növbə sayı ayrılır.
  async function reserve(source, { priced = false } = {}) {
    await ready;
    const quota = check(source);
    if (!quota.ok) return quota;
    const pending = reserved[quota.pool];
    const runLimit = quota.pool === 'social' ? socialRunUsd : runUsd;
    const budgetUsd = priced && runLimit > 0 && quota.limit > 0 ? Math.min(runLimit, quota.freeUsd) : 0;
    pending.calls++;
    pending.usd = round(pending.usd + budgetUsd);
    let settled = false;
    return { ok: true, budgetUsd, async settle(details) {
      if (settled) return;
      settled = true;
      try { if (details) await record({ ...details, source }); }
      finally {
        pending.calls--;
        pending.usd = round(pending.usd - budgetUsd);
      }
    } };
  }

  function agentUsage(n = 30) {
    const first = new Date(now());
    first.setDate(first.getDate() - n + 1);
    const from = dayOf(first.getTime()), to = dayOf(now()), totals = new Map();
    for (const [date, bucket] of days) {
      if (date < from || date > to) continue;
      for (const [agentId, row] of bucket.agents) {
        const combined = totals.get(agentId) || emptyUsage();
        for (const key of Object.keys(row)) combined[key] += row[key];
        totals.set(agentId, combined);
      }
    }
    return [...totals].map(([agentId, row]) => ({
      ...row, agentId, usd: row.pricedCalls ? round(row.usd) : null,
      averageUsd: row.pricedCalls ? round(row.usd / row.pricedCalls) : null,
    }));
  }

  function summary(n = 7) {
    const today = days.get(dayOf(now())) || emptyDay();
    const round2 = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)]).sort((a, b) => b[1] - a[1]));
    const recent = [...days.keys()].sort().slice(-n).map(d => ({ day: d, total: round(days.get(d).total), calls: days.get(d).calls }));
    return {
      day: dayOf(now()),
      limits: { work: dailyUsd, social: socialUsd },
      used: { work: round(spent('work')), social: round(spent('social')) },
      reservations: { work: { ...reserved.work }, social: { ...reserved.social } },
      callLimits: { work: dailyCalls, social: socialCalls },
      callsUsed: { ...today.callPools },
      today: { total: round(today.total), calls: today.calls, unknown: today.unknown, bySource: round2(today.bySource), byAgent: round2(today.byAgent) },
      recent, agents: agentUsage(n),
    };
  }

  return { record, check, reserve, summary, agentUsage, ready, flush };
}
