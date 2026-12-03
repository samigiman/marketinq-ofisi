// İş birjası: bu oyunu oynayan ofislər arasında ortaq namizəd siyahısı (Cloudflare Worker + D1).
// Bir ofisdən çıxarılan işçinin CV-si (Rəhbər razı olsa) bura göndərilir, başqa ofis onu işə götürə bilir.
//  - Ofislər anonimdir: qeydiyyatda təsadüfi id və gizli açar verilir, açarın yalnız heşi saxlanılır. E-poçt, ad soruşulmur.
//  - Brauzer bura birbaşa qoşulmur: yalnız ofisin öz serveri (server.mjs) danışır, ona görə CORS açılmır.
//  - Mətnlər təmizlənir: HTML/kod simvolları, link, e-poçt, telefon nömrəsi və kobud sözlər qəbul edilmir; uzunluq limitləri var.
//  - Bir namizədi yalnız bir ofis götürə bilər (atomik), namizəd 30 gündən sonra siyahıdan düşür.
//  - Limitlər: qeydiyyat bir IP-dən saatda 5, göndərmə bir ofisdən gündə 10, aktiv namizəd bir ofisdən 50.

const DAY = 24 * 3600 * 1000;
const TTL = 30 * DAY;
export const LIMITS = { register: [5, 3600 * 1000], publish: [10, DAY], active: 50, list: 30 };

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const randId = (n = 16) => hex(crypto.getRandomValues(new Uint8Array(n)));
const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

// --- məzmunun təmizlənməsi
const BAD = /\b(fuck|shit|bitch|nigg|siktir|gotver|göt|qəhbə|qehbe|orospu|amcıq|amciq|dalbayob|dəlbəyob)\w*/i;
const CONTACT = /(https?:\/\/|www\.|\b[\w.+-]+@[\w-]+\.[\w.]+|\+?\d[\d\s-]{6,}\d)/i;
function clean(v, max, { required = false } = {}) {
  if (v == null || v === '') { if (required) throw new Error('boş'); return ''; }
  const s = String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (required && !s) throw new Error('boş');
  if (s.length > max) throw new Error('uzun');
  if (/[<>{}`]/.test(s)) throw new Error('simvol');
  if (CONTACT.test(s)) throw new Error('əlaqə');
  if (BAD.test(s)) throw new Error('söz');
  return s;
}
const NAME = /^[A-Za-zƏəIıİiÖöÜüÇçŞşĞğ][A-Za-zƏəIıİiÖöÜüÇçŞşĞğ '’-]{0,23}$/;
const PERSONA = { age: 3, from: 40, bio: 400, view: 200, voice: 120, vibe: 120, quirk: 120, likes: 120, goal: 160, fear: 200 };
// Birjada olmayan vəzifələr (public/naming.js-dəki siyahı ilə eyni saxlanılır)
const OFF_ROLE = /(^|[^a-zəıöüçşğ])(ppc|sem|cpc|cpm|ads?|adwords|smm\s*ads)($|[^a-zəıöüçşğ])|reklam|advert|digital|dijital|d[iı]c[iı]tal|rəqəmsal|reqemsal|targ[ei]t|tarqet|hədəfləm|performance|performans|media\s*ba[yi]|media\s*buy|paid|ödənişli|trafik|traffic|arbitraj/i;
export function validateCv(cv) {
  const errors = [], out = { v: 1 };
  const f = (k, fn) => { try { const r = fn(); if (r !== '' && r != null) out[k] = r; } catch (e) { errors.push(`${k}:${e.message}`); } };
  f('name', () => { const n = clean(cv?.name, 24, { required: true }); if (!NAME.test(n)) throw new Error('ad'); return n; });
  f('role', () => { const r = clean(cv?.role, 60, { required: true }); if (OFF_ROLE.test(r.toLowerCase())) throw new Error('vəzifə'); return r; });
  out.gender = cv?.gender === 'm' ? 'm' : 'f';
  f('dept', () => (/^[a-z]{2,12}$/.test(cv?.dept || '') ? cv.dept : ''));
  f('skills', () => { const k = Array.isArray(cv?.skills) ? cv.skills.slice(0, 6).map(s => clean(s, 40)).filter(Boolean) : []; if (OFF_ROLE.test(k.join(' ').toLowerCase())) throw new Error('bacarıq'); return k; });
  out.persona = {};
  for (const [k, max] of Object.entries(PERSONA)) {
    try { const v = k === 'age' ? (Number.isInteger(cv?.persona?.age) && cv.persona.age >= 18 && cv.persona.age <= 75 ? cv.persona.age : '') : clean(cv?.persona?.[k], max); if (v !== '') out.persona[k] = v; }
    catch (e) { errors.push(`persona.${k}:${e.message}`); }
  }
  f('stats', () => ({
    tasks: Math.max(0, Math.min(9999, Number(cv?.stats?.tasks) | 0)), accepted: Math.max(0, Math.min(1, +cv?.stats?.accepted || 0)),
    ...(Number.isInteger(cv?.stats?.verifiedSkillPoints) ? { verifiedSkillPoints: Math.max(0, Math.min(20, cv.stats.verifiedSkillPoints)) } : {}),
    ...(Number.isInteger(cv?.stats?.acceptedRecent) ? { acceptedRecent: Math.max(0, Math.min(9999, cv.stats.acceptedRecent)) } : {}),
  }));
  f('prevCompany', () => clean(cv?.prevCompany, 40));
  f('reference', () => clean(cv?.reference, 400));
  f('knowledge', () => clean(cv?.knowledge, 700));
  return { ok: !errors.length, errors, cv: out };
}

// --- saxlama: D1 (Cloudflare) və ya yaddaşda (testlər, yerli işlətmə)
export function memStore() {
  const offices = new Map(), cands = new Map(), lim = new Map();
  return {
    async addOffice(id, hash, now) { offices.set(id, { hash, created: now }); },
    async officeHash(id) { return offices.get(id)?.hash || null; },
    async hit(key, max, windowMs, now) {
      const r = lim.get(key);
      if (!r || r.reset <= now) { lim.set(key, { n: 1, reset: now + windowMs }); return true; }
      if (r.n >= max) return false; r.n++; return true;
    },
    async addCand(c) { cands.set(c.id, { ...c }); },
    async activeCount(office, now) { return [...cands.values()].filter(c => c.office === office && !c.claimed_by && c.created > now - TTL).length; },
    async list(exclude, now, limit) {
      return [...cands.values()].filter(c => !c.claimed_by && c.created > now - TTL && c.office !== exclude).sort((a, b) => b.created - a.created).slice(0, limit);
    },
    async get(id) { return cands.get(id) || null; },
    async claim(id, office, now) { const c = cands.get(id); if (!c || c.claimed_by || c.created <= now - TTL) return false; c.claimed_by = office; c.claimed_at = now; return true; },
    async remove(id, office) { const c = cands.get(id); if (!c || c.office !== office || c.claimed_by) return false; cands.delete(id); return true; },
    async mine(office) { return [...cands.values()].filter(c => c.office === office).sort((a, b) => b.created - a.created).slice(0, 100); },
  };
}

export function d1Store(DB) {
  return {
    async addOffice(id, hash, now) { await DB.prepare('INSERT INTO offices (id, token_hash, created) VALUES (?, ?, ?)').bind(id, hash, now).run(); },
    async officeHash(id) { return (await DB.prepare('SELECT token_hash FROM offices WHERE id = ?').bind(id).first())?.token_hash || null; },
    async hit(key, max, windowMs, now) {
      const r = await DB.prepare('SELECT n, reset FROM limits WHERE key = ?').bind(key).first();
      if (!r || r.reset <= now) { await DB.prepare('INSERT OR REPLACE INTO limits (key, n, reset) VALUES (?, 1, ?)').bind(key, now + windowMs).run(); return true; }
      if (r.n >= max) return false;
      await DB.prepare('UPDATE limits SET n = n + 1 WHERE key = ?').bind(key).run(); return true;
    },
    async addCand(c) { await DB.prepare('INSERT INTO candidates (id, office, cv, created) VALUES (?, ?, ?, ?)').bind(c.id, c.office, JSON.stringify(c.cv), c.created).run(); },
    async activeCount(office, now) { return (await DB.prepare('SELECT COUNT(*) AS n FROM candidates WHERE office = ? AND claimed_by IS NULL AND created > ?').bind(office, now - TTL).first())?.n || 0; },
    async list(exclude, now, limit) {
      const { results } = await DB.prepare('SELECT * FROM candidates WHERE claimed_by IS NULL AND created > ? AND office != ? ORDER BY created DESC LIMIT ?').bind(now - TTL, exclude || '', limit).all();
      return results.map(r => ({ ...r, cv: JSON.parse(r.cv) }));
    },
    async get(id) { const r = await DB.prepare('SELECT * FROM candidates WHERE id = ?').bind(id).first(); return r ? { ...r, cv: JSON.parse(r.cv) } : null; },
    async claim(id, office, now) {
      const r = await DB.prepare('UPDATE candidates SET claimed_by = ?, claimed_at = ? WHERE id = ? AND claimed_by IS NULL AND created > ?').bind(office, now, id, now - TTL).run();
      return (r.meta?.changes || 0) === 1;
    },
    async remove(id, office) { const r = await DB.prepare('DELETE FROM candidates WHERE id = ? AND office = ? AND claimed_by IS NULL').bind(id, office).run(); return (r.meta?.changes || 0) === 1; },
    async mine(office) { const { results } = await DB.prepare('SELECT id, cv, created, claimed_by, claimed_at FROM candidates WHERE office = ? ORDER BY created DESC LIMIT 100').bind(office).all(); return results.map(r => ({ ...r, cv: JSON.parse(r.cv) })); },
  };
}

const summary = c => ({ id: c.id, created: c.created, cv: c.cv });

export async function handle(req, { store, now = () => Date.now() }) {
  const url = new URL(req.url);
  const t = now();
  const ip = req.headers.get('cf-connecting-ip') || 'yerli';
  // açar: "Authorization: Bearer <ofis>.<gizli açar>"
  const auth = async () => {
    const m = (req.headers.get('authorization') || '').match(/^Bearer ([a-f0-9]{32})\.([a-f0-9]{64})$/);
    if (!m) return null;
    const h = await store.officeHash(m[1]);
    return h && h === await sha256(m[2]) ? m[1] : null;
  };
  const body = async () => { const s = await req.text(); if (s.length > 16000) throw Object.assign(new Error('böyük'), { status: 413 }); try { return JSON.parse(s || '{}'); } catch { throw Object.assign(new Error('json'), { status: 400 }); } };
  try {
    if (url.pathname === '/v1/health') return json(200, { ok: true });
    if (url.pathname === '/v1/register' && req.method === 'POST') {
      if (!(await store.hit(`reg:${ip}`, ...LIMITS.register, t))) return json(429, { error: 'Çox qeydiyyat, bir az sonra' });
      const id = randId(16), secret = randId(32);
      await store.addOffice(id, await sha256(secret), t);
      return json(200, { office: id, token: `${id}.${secret}` });
    }
    const office = await auth();
    if (url.pathname === '/v1/candidates' && req.method === 'GET') {
      return json(200, (await store.list(office, t, LIMITS.list)).map(summary).filter(c => !OFF_ROLE.test(`${c.cv?.role || ''} ${(c.cv?.skills || []).join(' ')}`.toLowerCase())));
    }
    if (!office) return json(401, { error: 'Açar lazımdır' });
    if (url.pathname === '/v1/candidates' && req.method === 'POST') {
      const v = validateCv((await body()).cv);
      if (!v.ok) return json(400, { error: 'CV qəbul edilmədi', fields: v.errors });
      if ((await store.activeCount(office, t)) >= LIMITS.active) return json(429, { error: 'Birjada sizin çox namizədiniz var' });
      if (!(await store.hit(`pub:${office}`, ...LIMITS.publish, t))) return json(429, { error: 'Gündəlik göndərmə limiti doldu' });
      const id = randId(12);
      await store.addCand({ id, office, cv: v.cv, created: t });
      return json(200, { id });
    }
    if (url.pathname === '/v1/mine' && req.method === 'GET') {
      return json(200, (await store.mine(office)).map(c => ({ id: c.id, name: c.cv.name, created: c.created, claimed: !!c.claimed_by, claimedAt: c.claimed_at || null })));
    }
    const m = url.pathname.match(/^\/v1\/candidates\/([a-f0-9]{24})(\/claim)?$/);
    if (m && req.method === 'POST' && m[2]) {
      const c = await store.get(m[1]);
      if (!c) return json(404, { error: 'Namizəd yoxdur' });
      if (c.office === office) return json(409, { error: 'Öz işçinizi birjadan götürə bilməzsiniz' });
      if (!(await store.claim(m[1], office, t))) return json(409, { error: 'Bu namizədi artıq başqası işə götürüb' });
      return json(200, summary(c));
    }
    if (m && req.method === 'DELETE' && !m[2]) {
      return (await store.remove(m[1], office)) ? json(200, { ok: true }) : json(404, { error: 'Tapılmadı və ya artıq götürülüb' });
    }
    return json(404, { error: 'Yoxdur' });
  } catch (e) { return json(e.status || 500, { error: e.status ? e.message : 'Server xətası' }); }
}

export default {
  async fetch(req, env) { return handle(req, { store: d1Store(env.DB) }); },
};
