// İş birjasının müştərisi (ofis serveri tərəfi). Birjanın ünvanı BIRJA_URL və ya sehrbazdakı ayardan gəlir.
// İlk göndərmədə ofis anonim qeydiyyatdan keçir; açar outputs/birja.json-da saxlanılır (repoya düşmür, outputs/ gitignore-dadır).
// Birjaya xarakter yox, bacarıq bazası gedir: ad, vəzifə, bacarıqlar, peşəkar baxış, iş sayı, Rəhbərin tövsiyəsi, ümumiləşdirilmiş bilik
// və istəyə görə əvvəlki şirkətin adı. Yaddaş faylları, tapşırıqlar və söhbətlər getmir.
import { readFile, writeFile, rename } from 'node:fs/promises';

export function createBirja({ url, file, fetchImpl = globalThis.fetch, timeoutMs = 15000 }) {
  let cred = null;
  const load = (async () => { try { cred = JSON.parse(await readFile(file, 'utf8')); } catch {} })();
  const base = () => String(url() || '').replace(/\/+$/, '');
  const enabled = () => /^https?:\/\//.test(base());

  async function call(method, path, { body, auth = true } = {}) {
    await load;
    if (!enabled()) throw Object.assign(new Error('İş birjası qoşulmayıb'), { code: 503 });
    if (auth) await register();
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const r = await fetchImpl(base() + path, { method, signal: ac.signal,
        headers: { 'content-type': 'application/json', ...(auth && cred?.token ? { authorization: `Bearer ${cred.token}` } : {}) },
        body: body ? JSON.stringify(body) : undefined });
      const data = await r.json().catch(() => ({}));
      if (r.status === 401 && auth && cred) { cred = null; } // açar etibarsızdır: növbəti çağırışda yenidən qeydiyyat
      if (!r.ok) throw Object.assign(new Error(data.error || `Birja xətası (${r.status})`), { code: r.status, fields: data.fields });
      return data;
    } catch (e) {
      if (e.name === 'AbortError') throw Object.assign(new Error('Birja cavab vermir'), { code: 504 });
      throw e;
    } finally { clearTimeout(t); }
  }

  async function register() {
    if (cred?.token && cred.url === base()) return cred;
    const r = await call('POST', '/v1/register', { auth: false });
    cred = { url: base(), office: r.office, token: r.token, at: Date.now() };
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(cred), { mode: 0o600 }); await rename(tmp, file);
    return cred;
  }

  return {
    enabled,
    office: async () => { await load; return cred?.office || null; },
    publish: cv => call('POST', '/v1/candidates', { body: { cv } }),
    list: () => call('GET', '/v1/candidates'),
    claim: id => call('POST', `/v1/candidates/${id}/claim`),
    withdraw: id => call('DELETE', `/v1/candidates/${id}`),
    mine: () => call('GET', '/v1/mine'),
  };
}

// Bilikdən şirkətə aid adlar çıxarılır: şirkət, Rəhbər, müştərilər, həmkarlar. Model bunu etsə də, ikinci qat təhlükəsizlik.
export function scrub(text, names) {
  let s = String(text || '');
  const list = [...new Set(names.map(n => String(n || '').trim()).filter(n => n.length >= 3))].sort((a, b) => b.length - a.length);
  for (const n of list) {
    const re = new RegExp(`(?<![A-Za-zƏəIıİiÖöÜüÇçŞşĞğ])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[A-Za-zƏəIıİiÖöÜüÇçŞşĞğ]*`, 'giu');
    s = s.replace(re, '…');
  }
  return s.replace(/(https?:\/\/|www\.)\S+/gi, '').replace(/\b[\w.+-]+@[\w-]+\.[\w.]+/g, '').replace(/\+?\d[\d\s-]{6,}\d/g, '').replace(/\s+/g, ' ').trim();
}
