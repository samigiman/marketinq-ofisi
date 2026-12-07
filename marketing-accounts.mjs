// Şirkətin real marketinq hesabları. Açarlar yalnız bu fayldadır (0600, git-dən kənar).
// Brauzerə və agent prosesinin mühitinə düşmür. Agent yalnız qısaömürlü oxuma nişanı ilə
// 127.0.0.1-dəki ofisə sorğu göndərir; Google-a ofis serveri özü gedir.
//
// İlkin hal: yalnız oxumaq. Yazma (sitemap, büdcə, dayandırma) `writes: true` olanda belə
// birbaşa icra olunmur — Rəhbər təsdiq edənə qədər gözləyir.
//
// Yeni platforma əlavə etmək: PROVIDERS, READ_TOOLS və `readers` xəritəsinə bir oxuma funksiyası,
// `configured` və `probe` için bir budaq. Meta və TikTok artıq bu xəritədədir.

import { spawn } from 'node:child_process';
import { createHash, createSign, randomBytes, randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const PROVIDERS = ['gsc', 'ga4', 'ads', 'meta', 'tiktok'];
export const LABELS = {
  gsc: 'Google Search Console',
  ga4: 'Google Analytics 4',
  ads: 'Google Ads',
  meta: 'Meta Ads',
  tiktok: 'TikTok Ads',
};
const SCOPES = {
  gsc: 'https://www.googleapis.com/auth/webmasters.readonly',
  ga4: 'https://www.googleapis.com/auth/analytics.readonly',
  ads: 'https://www.googleapis.com/auth/adwords',
};
const EMAIL_SCOPE = 'https://www.googleapis.com/auth/userinfo.email';
const GSC_WRITE_SCOPE = 'https://www.googleapis.com/auth/webmasters';
const ADS_API = 'v26';
const META_VERSION = 'v27.0';
export const DEFAULT_ACCESS = {
  seo: ['gsc'],
  analyst: ['ga4'],
  cmo: ['gsc', 'ga4', 'ads'],
  marketer: ['ga4'],
  account: ['ga4', 'ads'],
};
export const READ_TOOLS = {
  gsc: ['gsc_queries', 'gsc_pages'],
  ga4: ['ga4_report'],
  ads: ['ads_campaigns'],
  meta: ['meta_campaigns'],
  tiktok: ['tiktok_campaigns'],
};
export const WRITE_TOOLS = {
  gsc: ['gsc_submit_sitemap'],
  ads: ['ads_set_status', 'ads_set_budget'],
};
const NEED = {
  gsc: /search console|axtarış|sorğu|açar söz|seo|\bquery\b|impression|indeks/i,
  ga4: /ga4|analitika|analytics|sessiya|istifadəçi|konversiya|trafik|gəlir/i,
  ads: /google ads|reklam|kampaniya|büdcə|\bcpc\b|\broas\b/i,
  meta: /meta ads|facebook ads|instagram reklam/i,
  tiktok: /tiktok/i,
};
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SITE = /^(https?:\/\/|sc-domain:)[^\s<>]{3,200}$/;
const CLIENT_ID = /^[\w.-]+\.apps\.googleusercontent\.com$/;
const DIGITS = /^\d{1,20}$/;

const fail = (message, code = 400) => Object.assign(new Error(message), { code });
const sha256 = value => createHash('sha256').update(value).digest('base64url');
const bakuDay = ts => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Baku', dateStyle: 'short' }).format(ts);
const defaultRange = () => ({ start: bakuDay(Date.now() - 28 * 86400000), end: bakuDay(Date.now() - 86400000) });
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const secretOk = v => typeof v === 'string' && v.length >= 8 && v.length <= 4096 && !/[\s\u0000-\u001f]/.test(v);
const scrub = v => String(v || '').replace(/ya29\.[0-9A-Za-z\-_]+/g, '[token]').replace(/-----BEGIN [^-]+-----[\s\S]*?-----END [^-]+-----/g, '[key]').slice(0, 400);

export function explainGoogleError(status, payload, { email = '' } = {}) {
  const err = payload?.error;
  const code = typeof err === 'string' ? err : (err?.status || '');
  const message = scrub(typeof err === 'string' ? (payload.error_description || err) : (err?.message || payload?.error_description || ''));
  const who = email ? ` Əlavə ediləcək ünvan: ${email}.` : '';
  if (/redirect_uri_mismatch/i.test(code + message)) {
    return 'Google girişi uyğun gəlmədi. Credentials-də "Desktop app" (masaüstü) client yaradın, "Web application" yox. Desktop client ünvanı özü qəbul edir. Web client yaratmısınızsa, xəta mətnindəki 127.0.0.1 ünvanını Authorized redirect URIs siyahısına əlavə edin.';
  }
  if (code === 'access_denied' || /access_denied/i.test(message)) {
    return 'İcazə pəncərəsi bağlandı və ya tətbiq təsdiqlənməyib. Google Cloud → OAuth consent screen: User type External, Publishing status Testing olsun və öz Gmail ünvanınız Test users siyahısında olsun. "Google hasn’t verified this app" çıxanda Advanced → Go to … (təhlükəsizdir: bu, sizin öz kompüterinizdəki ofisdir).';
  }
  if (code === 'invalid_client' || /invalid_client/i.test(message)) {
    return 'Client ID və ya Client Secret səhvdir. Google Cloud → APIs & Services → Credentials → Desktop client-dən hər ikisini yenidən köçürün. Secret-in əvvəlində və sonunda boşluq olmasın.';
  }
  if (code === 'invalid_grant' || /invalid_grant/i.test(message)) {
    return 'Google girişi artıq etibarlı deyil (vaxtı bitib, ləğv olunub və ya client dəyişib). Ayarlarda Google-u bir də qoşun.';
  }
  if (/developer.?token/i.test(message)) {
    return 'Google Ads developer token qəbul edilmədi. Google Ads → Alətlər → API Mərkəzi. Test token yalnız test hesabında işləyir; real reklam hesabı üçün Google-un Basic access təsdiqi lazımdır.';
  }
  if (status === 403 && /has not been used|accessNotConfigured|SERVICE_DISABLED|API has not been used|is disabled/i.test(message)) {
    return 'Google Cloud layihəsində API aktiv deyil. Enable edin: Google Search Console API, Google Analytics Data API, Google Analytics Admin API. Reklam üçün əlavə: Google Ads API.';
  }
  if (status === 403 || /PERMISSION_DENIED|forbidden|insufficient/i.test(code + message)) {
    return `Bu hesaba baxış icazəsi yoxdur.${who} Search Console → Ayarlar → İstifadəçilər: ünvanı əlavə edin. GA4 → Property → Property access management: Viewer. Google Ads-də həmin Google istifadəçisi hesabı görməlidir.`;
  }
  if (status === 401 || code === 'UNAUTHENTICATED') return 'Google girişi rədd edildi. Ayarlarda hesabı yenidən qoşun. ' + (message ? `(${message})` : '');
  if (message) return message;
  return `Google cavab vermədi (HTTP ${status || 'şəbəkə'}).`;
}

export function defaultProviders(agent) {
  if (!agent?.id) return [];
  if (DEFAULT_ACCESS[agent.id]) return [...DEFAULT_ACCESS[agent.id]];
  const role = `${agent.role || ''} ${(agent.skills || []).join(' ')}`.toLocaleLowerCase('az');
  const out = [];
  if (/seo|search console|axtarış/.test(role)) out.push('gsc');
  if (/analit|ga4|\bdata\b/.test(role)) out.push('ga4');
  if (/google ads|reklam|media buyer|perfomans|performance/.test(role)) out.push('ads');
  if (/meta ads|facebook ads|tiktok ads|ödənişli reklam/.test(role)) out.push('meta', 'tiktok');
  return [...new Set(out)];
}

export function accessFor(agent, overrides) {
  if (overrides && Object.hasOwn(overrides, agent?.id)) {
    const list = overrides[agent.id];
    return Array.isArray(list) ? [...new Set(list.filter(id => PROVIDERS.includes(id)))] : [];
  }
  return defaultProviders(agent);
}

export function rulesText(providers) {
  const list = providers.map(id => LABELS[id]).filter(Boolean).join(', ');
  if (!list) return '';
  return `Şirkətin hesabat dəftəri masandadır və yalnız oxumaq üçündür: ${list}. Rəqəmləri oradan götür, uydurma. Dəftərdə olmayan rəqəmi təxmin kimi işarələ. Reklam büdcəsini dəyişmirsən, kampaniyanı dayandırmırsan, sitemap göndərmirsən: belə dəyişiklik üçün Rəhbərin təsdiqi lazımdır, sən yalnız xahişi yazırsan.`;
}

export function questionNeedsData(text, providers) {
  const s = String(text || '');
  return providers.some(id => NEED[id]?.test(s));
}

export function mcpToolNames(providers, writes = false) {
  const names = providers.flatMap(id => READ_TOOLS[id] || []);
  if (writes) names.push(...providers.flatMap(id => WRITE_TOOLS[id] || []));
  return names.map(name => `mcp__ofis-hesabat__${name}`);
}

export function formatDoctor(report) {
  const word = { ok: 'ok', not_configured: 'not configured', error: 'error' };
  return (report.items || []).map(item => `${item.label}: ${word[item.status] || item.status}${item.reason ? ' — ' + item.reason : ''}`).join('\n');
}

function rangeOf(input) {
  const fallback = defaultRange();
  const start = input?.start || fallback.start;
  const end = input?.end || fallback.end;
  if (!DAY.test(start) || !DAY.test(end) || start > end) throw fail('Tarix YYYY-MM-DD olmalıdır və başlanğıc sonu keçməməlidir');
  const span = (Date.parse(end + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / 86400000;
  if (span > 180) throw fail('Ən çox 180 günlük dövr seçin');
  return { start, end };
}

function limitOf(value, cap = 25) {
  const n = value == null || value === '' ? 10 : Number(value);
  if (!Number.isInteger(n) || n < 1 || n > cap) throw fail(`Sətir sayı 1–${cap} olmalıdır`);
  return n;
}

const ownerLock = { held: false };

export function ownerQuestion(action) {
  const text = {
    '/api/connections/settings': 'Yazma və ya icazə dəyişikliyi yadda saxlanılsın?',
    '/api/connections/approve': 'Gözləyən əməliyyat Google-a göndərilsin?',
    '/api/connections/google/service-account': 'Google servis hesabı bu kompüterdə saxlanılsın?',
    '/api/connections/ads-token': 'Google Ads developer tokeni saxlanılsın?',
    '/api/connections/meta': 'Meta Ads açarı saxlanılsın?',
    '/api/connections/tiktok': 'TikTok Ads açarı saxlanılsın?',
    '/api/connections/select': 'Seçilmiş saytlar və kabinetlər yadda saxlanılsın?',
    '/api/connections/disconnect': 'Bu hesab ayrılsın?',
    '/api/connections/reject': 'Gözləyən əməliyyat ləğv edilsin?',
    '/api/connections/google/start': 'Google giriş pəncərəsi açılsın?',
    '/api/connections/discover': 'Hesablardakı saytlar və kabinetlər oxunsun?',
  }[action] || 'Bu hesab əməliyyatı icra olunsun?';
  return `Marketinq ofisi. Bunu siz istəmisinizsə İcazə ver seçin. ${text}`;
}

// Başlıq təqlidi kifayət deyil. Ofis prosesi ekranda pəncərə açır; yerli HTTP müştərisi onu basa bilməz.
export function decideOwner(action, { spawnImpl = spawn, platform = process.platform, tty = process.stdin.isTTY, lock = ownerLock, answer = askTty } = {}) {
  if (process.env.OFIS_OWNER_CONFIRM === 'deny') return Promise.resolve(false);
  if (lock.held) return Promise.resolve(false);
  lock.held = true;
  const question = ownerQuestion(action);
  const release = ok => { lock.held = false; return ok === true; };
  return askGui(question, spawnImpl, platform).then(result => {
    if (result === 'yes') return release(true);
    if (result === 'no') return release(false);
    if (!tty) return release(false);
    return answer(question).then(ok => release(ok));
  });
}

function askGui(question, spawnImpl, platform) {
  let cmd, args;
  if (platform === 'darwin') {
    cmd = 'osascript';
    args = ['-e', `display dialog ${JSON.stringify(question)} buttons {"Ləğv et", "İcazə ver"} default button "Ləğv et" cancel button "Ləğv et" with title "Marketinq ofisi" giving up after 45`];
  } else if (platform === 'win32') {
    cmd = 'powershell.exe';
    args = ['-NoProfile', '-STA', '-Command', `Add-Type -AssemblyName System.Windows.Forms; $r = [System.Windows.Forms.MessageBox]::Show('${question.replace(/'/g, "''")}','Marketinq ofisi',[System.Windows.Forms.MessageBoxButtons]::YesNo,[System.Windows.Forms.MessageBoxIcon]::Warning,[System.Windows.Forms.MessageBoxDefaultButton]::Button2); if ($r -ne 'Yes') { exit 1 }`];
  } else {
    cmd = 'zenity';
    args = ['--question', '--default-cancel', '--title=Marketinq ofisi', `--text=${question}`, '--timeout=45', '--ok-label=İcazə ver', '--cancel-label=Ləğv et'];
  }
  if (platform !== 'darwin' && platform !== 'win32' && spawnImpl === spawn && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    return Promise.resolve('missing');
  }
  return new Promise(resolve => {
    let out = '';
    let settled = false;
    let child;
    let timer = null;
    const finish = value => { if (settled) return; settled = true; clearTimeout(timer); resolve(value); };
    try { child = spawnImpl(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'] }); }
    catch { return resolve('missing'); }
    if (!child?.on) return resolve('missing');
    timer = setTimeout(() => { child.kill?.(); finish('no'); }, 50_000);
    child.stdout?.on?.('data', chunk => { out += chunk; });
    child.on('error', () => finish('missing'));
    child.on('close', code => {
      // Mənfi kod prosesin açılmadığını bildirir (ENOENT −2). İstifadəçinin ləğvi 1-dir.
      if (typeof code === 'number' && code < 0) return finish('missing');
      if (code !== 0) return finish('no');
      if (platform === 'darwin') finish(out.includes('İcazə ver') && !out.includes('gave up:true') ? 'yes' : 'no');
      else finish('yes');
    });
  });
}

function askTty(question) {
  return new Promise(resolve => {
    const timer = setTimeout(() => { process.stdin.pause(); resolve(false); }, 45_000);
    process.stdout.write(`\n${question} (hə/yox) `);
    process.stdin.setEncoding('utf8');
    process.stdin.once('data', line => {
      clearTimeout(timer);
      process.stdin.pause();
      resolve(String(line).trim().toLocaleLowerCase('az') === 'hə');
    });
    process.stdin.resume();
  });
}

const askOwner = action => decideOwner(action);

export function createMarketingAccounts(file, { fetchImpl = fetch, now = () => Date.now(), confirm = askOwner } = {}) {
  const tokens = new Map();
  const pendingOauth = new Map();
  const googleCache = new Map();
  const briefCache = new Map();
  const toolHits = new Map();
  let writing = Promise.resolve();
  let lastProbe = null;
  let roster = [];
  const ownerPost = (pathname, method) => method === 'POST' && pathname !== '/api/connections/tool' && pathname !== '/api/connections/doctor';

  const read = async () => {
    try { return JSON.parse(await readFile(file, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
  };
  const update = mutator => {
    const next = writing.then(async () => {
      const data = await read();
      lastProbe = null;
      const result = await mutator(data);
      const temp = file + '.' + randomUUID() + '.tmp';
      await mkdir(path.dirname(file), { recursive: true });
      try {
        await writeFile(temp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
        await chmod(temp, 0o600);
        await rename(temp, file);
        await chmod(file, 0o600);
      } catch (error) {
        await unlink(temp).catch(() => {});
        throw error;
      }
      googleCache.clear();
      briefCache.clear();
      return result === undefined ? data : result;
    });
    writing = next.catch(() => {});
    return next;
  };

  function issueToken(agentId) {
    const token = randomBytes(32).toString('hex');
    tokens.set(token, { agentId, exp: now() + 30 * 60_000 });
    if (tokens.size > 200) for (const [key, row] of tokens) if (row.exp <= now()) tokens.delete(key);
    return token;
  }
  function agentFromAuth(header) {
    const match = /^Bearer\s+([a-f0-9]{64})$/.exec(header || '');
    if (!match) return null;
    const row = tokens.get(match[1]);
    if (!row || row.exp <= now()) { tokens.delete(match[1]); return null; }
    return row.agentId;
  }

  async function callJson(url, options = {}) {
    let response;
    try {
      response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(12000), ...options });
    } catch { throw fail('Xidmətlə əlaqə alınmadı. İnterneti yoxlayın.', 502); }
    const text = await response.text();
    let payload = null;
    try { payload = text ? JSON.parse(text) : {}; }
    catch { payload = { error: { message: scrub(text) } }; }
    return { response, payload };
  }

  async function google(url, options, { email } = {}) {
    const { response, payload } = await callJson(url, options);
    if (!response.ok || payload?.error) throw fail(explainGoogleError(response.status, payload, { email }), response.status === 401 || response.status === 403 ? 403 : 502);
    return payload;
  }

  async function serviceToken(sa, scope) {
    const key = 'sa:' + scope;
    const hit = googleCache.get(key);
    if (hit && hit.until > now()) return hit.token;
    const iat = Math.floor(now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const claim = Buffer.from(JSON.stringify({
      iss: sa.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600,
    })).toString('base64url');
    const signer = createSign('RSA-SHA256');
    signer.update(`${header}.${claim}`);
    signer.end();
    const assertion = `${header}.${claim}.${signer.sign(sa.private_key).toString('base64url')}`;
    const { response, payload } = await callJson('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    });
    if (!response.ok || !secretOk(payload?.access_token || '')) throw fail(explainGoogleError(response.status, payload, { email: sa.client_email }), 403);
    googleCache.set(key, { token: payload.access_token, until: now() + Math.max(30, Number(payload.expires_in) - 60) * 1000 });
    return payload.access_token;
  }

  async function refreshToken(googleAuth, scope) {
    const key = 'oauth:' + scope;
    const hit = googleCache.get(key);
    if (hit && hit.until > now()) return hit.token;
    const { response, payload } = await callJson('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: googleAuth.clientId, client_secret: googleAuth.clientSecret,
        refresh_token: googleAuth.refreshToken, grant_type: 'refresh_token',
      }),
    });
    if (!response.ok || !secretOk(payload?.access_token || '')) {
      throw fail(explainGoogleError(response.status, payload, { email: googleAuth.email }), 403);
    }
    googleCache.set(key, { token: payload.access_token, until: now() + Math.max(30, Number(payload.expires_in) - 60) * 1000 });
    return payload.access_token;
  }

  async function bearer(data, provider, { write = false } = {}) {
    const g = data.google || {};
    if (provider === 'ads') {
      if (!g.refreshToken) throw fail('Google Ads üçün Google girişi (OAuth) lazımdır. Servis hesabı adi reklam hesabında işləmir.', 409);
      if (!(g.scopes || []).includes(SCOPES.ads)) throw fail('Bu Google girişində reklam icazəsi yoxdur. Qoşulmanı Google Ads işarəsi ilə yenidən edin.', 409);
      return refreshToken(g, SCOPES.ads);
    }
    const scope = write && provider === 'gsc' ? GSC_WRITE_SCOPE : SCOPES[provider];
    if (g.serviceAccount?.private_key) return serviceToken(g.serviceAccount, scope);
    if (!g.refreshToken) throw fail('Google hesabı qoşulmayıb', 409);
    if (write && provider === 'gsc' && !(g.scopes || []).includes(GSC_WRITE_SCOPE)) {
      throw fail('Sitemap göndərmək üçün yazma icazəsi lazımdır. Yazmanı ayarlarda açın və Google-u yenidən qoşun.', 403);
    }
    return refreshToken(g, (g.scopes || []).filter(s => s !== SCOPES.ads).join(' ') || scope);
  }

  const authHeader = token => ({ authorization: `Bearer ${token}`, accept: 'application/json' });
  const emailOf = data => data.google?.serviceAccount?.client_email || data.google?.email || '';

  function configured(data, id) {
    const g = data.google || {};
    const googleOn = !!(g.refreshToken || g.serviceAccount?.private_key);
    if (id === 'gsc') return googleOn && (data.gsc || []).length > 0;
    if (id === 'ga4') return googleOn && (data.ga4 || []).length > 0;
    if (id === 'ads') return !!(g.refreshToken && data.ads?.developerToken && (data.ads.customers || []).length);
    if (id === 'meta') return !!(secretOk(data.meta?.accessToken || '') && DIGITS.test(data.meta?.adAccountId || ''));
    if (id === 'tiktok') return !!(secretOk(data.tiktok?.accessToken || '') && DIGITS.test(data.tiktok?.advertiserId || ''));
    return false;
  }

  async function readyFor(agent) {
    const data = await read();
    return accessFor(agent, data.access).filter(id => configured(data, id));
  }

  function structural(data, id) {
    const g = data.google || {};
    const googleOn = !!(g.refreshToken || g.serviceAccount?.private_key);
    if (id === 'gsc' || id === 'ga4') {
      if (!googleOn) return { status: 'not_configured', reason: 'Google hesabı qoşulmayıb' };
      const picked = id === 'gsc' ? (data.gsc || []).length : (data.ga4 || []).length;
      if (!picked) return { status: 'not_configured', reason: 'Giriş var, amma sayt və ya property seçilməyib' };
      return null;
    }
    if (id === 'ads') {
      if (!g.refreshToken && !data.ads?.developerToken) return { status: 'not_configured', reason: 'Google Ads qoşulmayıb. OAuth girişi və developer token lazımdır' };
      if (!g.refreshToken) return { status: 'not_configured', reason: 'Google Ads üçün Google girişi (OAuth) lazımdır. Servis hesabı kifayət etmir' };
      if (!data.ads?.developerToken) return { status: 'not_configured', reason: 'Google Ads developer token yazılmayıb (API Mərkəzi)' };
      if (!(data.ads.customers || []).length) return { status: 'not_configured', reason: 'Reklam hesabı seçilməyib' };
      return null;
    }
    if (id === 'meta' && !configured(data, 'meta')) return { status: 'not_configured', reason: 'Meta Ads istəyə bağlıdır və hələ qoşulmayıb' };
    if (id === 'tiktok' && !configured(data, 'tiktok')) return { status: 'not_configured', reason: 'TikTok Ads istəyə bağlıdır və hələ qoşulmayıb' };
    return null;
  }

  async function probeOne(data, id) {
    const base = structural(data, id);
    if (base) return { id, label: LABELS[id], ...base };
    try {
      if (id === 'gsc') {
        const token = await bearer(data, 'gsc');
        const site = data.gsc[0];
        const range = rangeOf({});
        await google(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, {
          method: 'POST', headers: { ...authHeader(token), 'content-type': 'application/json' },
          body: JSON.stringify({ startDate: range.start, endDate: range.end, dimensions: ['query'], rowLimit: 1, type: 'web' }),
        }, { email: emailOf(data) });
        return { id, label: LABELS[id], status: 'ok', reason: data.gsc.join(', ') };
      }
      if (id === 'ga4') {
        const token = await bearer(data, 'ga4');
        const property = data.ga4[0];
        await google(`https://analyticsdata.googleapis.com/v1beta/properties/${property.propertyId}:runReport`, {
          method: 'POST', headers: { ...authHeader(token), 'content-type': 'application/json' },
          body: JSON.stringify({ dateRanges: [rangeOf({})].map(r => ({ startDate: r.start, endDate: r.end })), metrics: [{ name: 'sessions' }], limit: 1 }),
        }, { email: emailOf(data) });
        return { id, label: LABELS[id], status: 'ok', reason: data.ga4.map(p => p.label || p.propertyId).join(', ') };
      }
      if (id === 'ads') {
        await adsSearch(data, data.ads.customers[0], 'SELECT customer.id FROM customer LIMIT 1');
        return { id, label: LABELS[id], status: 'ok', reason: data.ads.customers.map(c => c.label || c.customerId).join(', ') };
      }
      if (id === 'meta') {
        const version = data.meta.version || META_VERSION;
        await metaGet(data, `https://graph.facebook.com/${version}/act_${data.meta.adAccountId}?fields=name`);
        return { id, label: LABELS[id], status: 'ok', reason: 'act_' + data.meta.adAccountId };
      }
      const info = await tiktok(data, 'advertiser/info/', { advertiser_ids: JSON.stringify([data.tiktok.advertiserId]) });
      const name = info.data?.list?.[0]?.name || data.tiktok.advertiserId;
      return { id, label: LABELS[id], status: 'ok', reason: String(name) };
    } catch (error) {
      return { id, label: LABELS[id], status: 'error', reason: error.message };
    }
  }

  async function doctor() {
    const data = await read();
    const items = await Promise.all(PROVIDERS.map(id => probeOne(data, id)));
    lastProbe = { at: now(), items };
    return { checkedAt: lastProbe.at, writes: data.writes === true, items };
  }

  function publicView(data, team = roster) {
    const g = data.google || {};
    return {
      writes: data.writes === true,
      google: {
        connected: !!(g.refreshToken || g.serviceAccount?.private_key),
        method: g.serviceAccount?.private_key ? 'service-account' : (g.refreshToken ? 'oauth' : null),
        email: emailOf(data) || null,
        scopes: g.scopes || [],
        adsReady: !!(g.refreshToken && (g.scopes || []).includes(SCOPES.ads)),
      },
      selected: {
        gsc: data.gsc || [],
        ga4: (data.ga4 || []).map(p => ({ propertyId: p.propertyId, label: p.label || '' })),
        ads: (data.ads?.customers || []).map(c => ({ customerId: c.customerId, loginCustomerId: c.loginCustomerId || '', label: c.label || '' })),
      },
      ads: { developerToken: !!data.ads?.developerToken },
      meta: { connected: configured(data, 'meta'), adAccountId: data.meta?.adAccountId || '' },
      tiktok: { connected: configured(data, 'tiktok'), advertiserId: data.tiktok?.advertiserId || '' },
      access: (team || []).map(agent => ({
        id: agent.id, name: agent.name, role: agent.role,
        providers: accessFor(agent, data.access),
        defaults: defaultProviders(agent),
      })),
      pending: (data.pending || []).map(({ id, agentId, action, args, at }) => ({ id, agentId, action, args, at })),
      items: lastProbe?.items || PROVIDERS.map(id => ({ id, label: LABELS[id], ...(structural(data, id) || { status: 'not_configured', reason: 'Hələ yoxlanmayıb. «Yoxla» düyməsini basın.' }) })),
      checkedAt: lastProbe?.at || null,
    };
  }

  async function gscQuery(data, site, dimension, range, rowLimit) {
    if (!SITE.test(site)) throw fail('Search Console saytı düzgün deyil');
    if (!(data.gsc || []).includes(site)) throw fail('Bu sayt seçilməyib');
    const token = await bearer(data, 'gsc');
    const payload = await google(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, {
      method: 'POST', headers: { ...authHeader(token), 'content-type': 'application/json' },
      body: JSON.stringify({ startDate: range.start, endDate: range.end, dimensions: [dimension], rowLimit, type: 'web' }),
    }, { email: emailOf(data) });
    return (payload.rows || []).map(row => ({
      key: clip(row.keys?.[0], 300),
      clicks: row.clicks ?? null,
      impressions: row.impressions ?? null,
      ctr: row.ctr ?? null,
      position: row.position ?? null,
    }));
  }

  async function ga4Report(data, property, range) {
    if (!DIGITS.test(property.propertyId || '')) throw fail('GA4 property identifikatoru düzgün deyil');
    const token = await bearer(data, 'ga4');
    const headers = { ...authHeader(token), 'content-type': 'application/json' };
    const dateRanges = [{ startDate: range.start, endDate: range.end }];
    const totals = await google(`https://analyticsdata.googleapis.com/v1beta/properties/${property.propertyId}:runReport`, {
      method: 'POST', headers, body: JSON.stringify({
        dateRanges, metrics: ['sessions', 'totalUsers', 'keyEvents', 'totalRevenue'].map(name => ({ name })),
      }),
    }, { email: emailOf(data) });
    const values = totals.rows?.[0]?.metricValues || [];
    return {
      propertyId: property.propertyId,
      label: property.label || property.propertyId,
      currency: totals.metadata?.currencyCode || null,
      sessions: values[0]?.value ?? null,
      users: values[1]?.value ?? null,
      conversions: values[2]?.value ?? null,
      revenue: values[3]?.value ?? null,
    };
  }

  function adsHeaders(data, customer, token) {
    const headers = { ...authHeader(token), 'content-type': 'application/json', 'developer-token': data.ads.developerToken };
    if (customer.loginCustomerId) headers['login-customer-id'] = customer.loginCustomerId;
    return headers;
  }
  async function adsSearch(data, customer, query) {
    const token = await bearer(data, 'ads');
    return google(`https://googleads.googleapis.com/${ADS_API}/customers/${customer.customerId}/googleAds:search`, {
      method: 'POST', headers: adsHeaders(data, customer, token), body: JSON.stringify({ query }),
    }, { email: emailOf(data) });
  }
  async function adsMutate(data, customer, resource, body) {
    if (data.writes !== true) throw fail('Yazma bağlıdır. Ayarlarda açıq şəkildə açılmalıdır və Rəhbər təsdiq etməlidir.', 403);
    const token = await bearer(data, 'ads');
    return google(`https://googleads.googleapis.com/${ADS_API}/customers/${customer.customerId}/${resource}:mutate`, {
      method: 'POST', headers: adsHeaders(data, customer, token), body: JSON.stringify(body),
    }, { email: emailOf(data) });
  }

  async function metaGet(data, url) {
    const { response, payload } = await callJson(url, { headers: authHeader(data.meta.accessToken) });
    if (!response.ok || payload?.error) {
      const message = scrub(payload?.error?.message || '');
      if (/validating access token|session has expired|Error validating/i.test(message)) throw fail('Meta tokeni etibarlı deyil və ya vaxtı bitib. Events Manager-dən yeni token yaradıb yenidən yapışdırın.', 403);
      if (response.status === 403 || /permission/i.test(message)) throw fail('Bu Meta reklam hesabına baxış yoxdur. Tokenin ads_read icazəsi və hesabın sizin Business Manager-də olması lazımdır.', 403);
      throw fail(message || 'Meta Ads cavab vermədi', 502);
    }
    return payload;
  }

  async function tiktok(data, method, params) {
    const url = new URL('https://business-api.tiktok.com/open_api/v1.3/' + method);
    for (const [key, value] of Object.entries(params || {})) url.searchParams.set(key, value);
    const { response, payload } = await callJson(url, { headers: { 'access-token': data.tiktok.accessToken, accept: 'application/json' } });
    if (!response.ok || (payload && payload.code && payload.code !== 0)) {
      const message = scrub(payload?.message || '');
      throw fail(message || 'TikTok Ads cavab vermədi', response.status === 401 ? 403 : 502);
    }
    return payload || {};
  }

  function pickGsc(data, site) {
    const sites = data.gsc || [];
    const chosen = site || sites[0];
    if (!sites.includes(chosen)) throw fail('Bu işçinin Search Console saytı seçilməyib', 403);
    return chosen;
  }
  function pickGa4(data, propertyId) {
    const list = data.ga4 || [];
    const chosen = list.find(p => p.propertyId === String(propertyId || list[0]?.propertyId || ''));
    if (!chosen) throw fail('Bu işçinin GA4 property-si seçilməyib', 403);
    return chosen;
  }
  function pickAds(data, customerId) {
    const list = data.ads?.customers || [];
    const id = String(customerId || list[0]?.customerId || '').replace(/-/g, '');
    const chosen = list.find(c => c.customerId === id);
    if (!chosen) throw fail('Bu işçinin Google Ads hesabı seçilməyib', 403);
    return chosen;
  }

  async function executeRead(data, name, args) {
    const range = rangeOf(args);
    if (name === 'gsc_queries' || name === 'gsc_pages') {
      const site = pickGsc(data, args.siteUrl);
      const rows = await gscQuery(data, site, name === 'gsc_queries' ? 'query' : 'page', range, limitOf(args.limit));
      return { provider: 'gsc', site, ...range, rows };
    }
    if (name === 'ga4_report') {
      const property = pickGa4(data, args.propertyId);
      return { provider: 'ga4', ...range, ...(await ga4Report(data, property, range)) };
    }
    if (name === 'ads_campaigns') {
      const customer = pickAds(data, args.customerId);
      const query = `SELECT campaign.id, campaign.name, campaign.status, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, customer.currency_code FROM campaign WHERE segments.date BETWEEN '${range.start}' AND '${range.end}' AND campaign.status != 'REMOVED' ORDER BY metrics.impressions DESC LIMIT ${limitOf(args.limit)}`;
      const payload = await adsSearch(data, customer, query);
      return {
        provider: 'ads', customerId: customer.customerId, ...range,
        rows: (payload.results || []).map(row => ({
          id: row.campaign?.id || '',
          name: clip(row.campaign?.name, 160),
          status: row.campaign?.status || '',
          impressions: row.metrics?.impressions ?? null,
          clicks: row.metrics?.clicks ?? null,
          cost: (row.metrics?.costMicros ?? row.metrics?.cost_micros) != null ? Number(row.metrics?.costMicros ?? row.metrics?.cost_micros) / 1e6 : null,
          conversions: row.metrics?.conversions ?? null,
          currency: row.customer?.currencyCode || row.customer?.currency_code || null,
        })),
      };
    }
    if (name === 'meta_campaigns') {
      const version = data.meta.version || META_VERSION;
      const params = new URLSearchParams({
        level: 'campaign', fields: 'campaign_name,impressions,clicks,spend',
        time_range: JSON.stringify({ since: range.start, until: range.end }), limit: String(limitOf(args.limit)),
      });
      const payload = await metaGet(data, `https://graph.facebook.com/${version}/act_${data.meta.adAccountId}/insights?${params}`);
      return { provider: 'meta', adAccountId: data.meta.adAccountId, ...range, rows: payload.data || [] };
    }
    if (name === 'tiktok_campaigns') {
      const payload = await tiktok(data, 'report/integrated/get/', {
        advertiser_id: data.tiktok.advertiserId,
        report_type: 'BASIC',
        data_level: 'AUCTION_CAMPAIGN',
        dimensions: JSON.stringify(['campaign_id']),
        metrics: JSON.stringify(['campaign_name', 'spend', 'impressions', 'clicks']),
        start_date: range.start,
        end_date: range.end,
        page_size: String(limitOf(args.limit)),
      });
      return { provider: 'tiktok', advertiserId: data.tiktok.advertiserId, ...range, rows: payload.data?.list || [] };
    }
    throw fail('Belə hesabat aləti yoxdur');
  }

  const readers = {
    async gsc_queries(data, args) { return executeRead(data, 'gsc_queries', args); },
    async gsc_pages(data, args) { return executeRead(data, 'gsc_pages', args); },
    async ga4_report(data, args) { return executeRead(data, 'ga4_report', args); },
    async ads_campaigns(data, args) { return executeRead(data, 'ads_campaigns', args); },
    async meta_campaigns(data, args) { return executeRead(data, 'meta_campaigns', args); },
    async tiktok_campaigns(data, args) { return executeRead(data, 'tiktok_campaigns', args); },
  };

  function providerOfTool(name) {
    for (const [id, names] of Object.entries(READ_TOOLS)) if (names.includes(name)) return id;
    for (const [id, names] of Object.entries(WRITE_TOOLS)) if (names.includes(name)) return id;
    return null;
  }

  async function executeWrite(data, item) {
    if (data.writes !== true) throw fail('Yazma bağlıdır. Ayarlarda açıq şəkildə açılmalıdır və Rəhbər təsdiq etməlidir.', 403);
    if (item.action === 'gsc_submit_sitemap') {
      const site = pickGsc(data, item.args.siteUrl);
      const feed = String(item.args.sitemapUrl || '');
      if (!/^https:\/\/[^\s<>]{8,300}$/.test(feed)) throw fail('Sitemap ünvanı https ilə olmalıdır');
      const token = await bearer(data, 'gsc', { write: true });
      const { response, payload } = await callJson(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/sitemaps/${encodeURIComponent(feed)}`, {
        method: 'PUT', headers: authHeader(token),
      });
      if (!response.ok) throw fail(explainGoogleError(response.status, payload, { email: emailOf(data) }), 403);
      return { ok: true, site, sitemapUrl: feed };
    }
    if (item.action === 'ads_set_status' || item.action === 'ads_set_budget') {
      const customer = pickAds(data, item.args.customerId);
      const campaignId = String(item.args.campaignId || '');
      if (!/^\d{1,20}$/.test(campaignId)) throw fail('Kampaniya identifikatoru düzgün deyil');
      if (item.action === 'ads_set_status') {
        const status = item.args.status === 'ENABLED' ? 'ENABLED' : item.args.status === 'PAUSED' ? 'PAUSED' : '';
        if (!status) throw fail('Status yalnız PAUSED və ya ENABLED ola bilər');
        await adsMutate(data, customer, 'campaigns', {
          operations: [{ update: { resourceName: `customers/${customer.customerId}/campaigns/${campaignId}`, status }, updateMask: 'status' }],
        });
        return { ok: true, customerId: customer.customerId, campaignId, status };
      }
      const amount = Number(item.args.amount);
      const micros = Math.round(amount * 1e6);
      if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(micros)) throw fail('Büdcə məbləği düzgün deyil');
      const found = await adsSearch(data, customer, `SELECT campaign.id, campaign_budget.resource_name FROM campaign WHERE campaign.id = ${campaignId} LIMIT 1`);
      const resource = found.results?.[0]?.campaignBudget?.resourceName || '';
      if (!/^customers\/\d+\/campaignBudgets\/\d+$/.test(resource)) throw fail('Kampaniyanın büdcəsi tapılmadı');
      await adsMutate(data, customer, 'campaignBudgets', {
        operations: [{ update: { resourceName: resource, amountMicros: String(micros) }, updateMask: 'amount_micros' }],
      });
      return { ok: true, customerId: customer.customerId, campaignId, amountMicros: String(micros) };
    }
    throw fail('Bu yazma əməliyyatı tanınmadı');
  }

  async function tool(agent, name, args = {}) {
    const data = await read();
    const provider = providerOfTool(name);
    if (!provider) throw fail('Belə hesabat aləti yoxdur');
    const allowed = accessFor(agent, data.access);
    if (!allowed.includes(provider)) throw fail('Bu işçinin bu hesaba icazəsi yoxdur', 403);
    if (!configured(data, provider)) throw fail(`${LABELS[provider]} qoşulmayıb`, 409);
    if (WRITE_TOOLS[provider]?.includes(name)) validateWrite(name, args);
    const hits = (toolHits.get(agent.id) || []).filter(t => now() - t < 60_000);
    if (hits.length >= 30) throw fail('Bu işçi bir dəqiqədə çox hesabat sorğusu göndərdi. Bir az gözləyin.', 429);
    hits.push(now()); toolHits.set(agent.id, hits);
    if (WRITE_TOOLS[provider]?.includes(name)) {
      if (data.writes !== true) throw fail('Yazma bağlıdır. Ayarlarda açıq şəkildə açılmalıdır və Rəhbər təsdiq etməlidir.', 403);
      const item = { id: randomUUID(), agentId: agent.id, action: name, args, at: now() };
      await update(async current => {
        current.pending = [...(current.pending || []), item].slice(-20);
      });
      return { approval: 'pending', id: item.id, action: name };
    }
    return readers[name](data, args || {});
  }

  async function brief(agent) {
    const data = await read();
    const providers = accessFor(agent, data.access).filter(id => configured(data, id));
    if (!providers.length) return '';
    const key = agent.id + ':' + JSON.stringify(providers) + ':' + bakuDay(now());
    const hit = briefCache.get(key);
    if (hit && hit.until > now()) return hit.text;
    const parts = [`Dövr: ${defaultRange().start} — ${defaultRange().end} (Bakı).`];
    for (const id of providers) {
      try {
        if (id === 'gsc') {
          for (const site of data.gsc.slice(0, 2)) {
            const rows = await gscQuery(data, site, 'query', defaultRange(), 8);
            parts.push(`Search Console ${site}: ` + (rows.map(r => `${r.key} (klik ${r.clicks}, göstəriş ${r.impressions})`).join('; ') || 'sətir yoxdur'));
          }
        } else if (id === 'ga4') {
          for (const property of data.ga4.slice(0, 2)) {
            const row = await ga4Report(data, property, defaultRange());
            parts.push(`GA4 ${row.label}: sessiya ${row.sessions}, istifadəçi ${row.users}, konversiya ${row.conversions}, gəlir ${row.revenue} ${row.currency || ''}`.trim());
          }
        } else if (id === 'ads') {
          const customer = data.ads.customers[0];
          const report = await executeRead(data, 'ads_campaigns', { customerId: customer.customerId, limit: 8 });
          parts.push(`Google Ads ${customer.customerId}: ` + (report.rows.map(r => `${r.name} [${r.status}] xərc ${r.cost} ${r.currency || ''} klik ${r.clicks}`).join('; ') || 'kampaniya yoxdur'));
        } else if (id === 'meta') {
          const report = await executeRead(data, 'meta_campaigns', { limit: 8 });
          parts.push('Meta Ads: ' + JSON.stringify(report.rows).slice(0, 800));
        } else if (id === 'tiktok') {
          const report = await executeRead(data, 'tiktok_campaigns', { limit: 8 });
          parts.push('TikTok Ads: ' + JSON.stringify(report.rows).slice(0, 800));
        }
      } catch (error) { parts.push(`${LABELS[id]} açılmadı: ${error.message}`); }
    }
    const text = parts.join('\n').slice(0, 4000);
    briefCache.set(key, { text, until: now() + 10 * 60_000 });
    return text;
  }

  async function writeMcpConfig(dir, { url, agent, nodePath, scriptPath }) {
    const data = await read();
    const providers = accessFor(agent, data.access).filter(id => configured(data, id));
    if (!providers.length) return null;
    let target;
    try { target = new URL(url); } catch { throw fail('Ofis ünvanı düzgün deyil'); }
    if (target.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(target.hostname)) throw fail('Hesabat aləti yalnız yerli ofisə bağlanır');
    const token = issueToken(agent.id);
    const cfg = {
      mcpServers: {
        'ofis-hesabat': {
          command: nodePath,
          args: [scriptPath],
          env: {
            OFIS_URL: target.origin + target.pathname,
            OFIS_TOKEN: token,
            OFIS_PROVIDERS: providers.join(','),
            OFIS_WRITES: data.writes === true ? '1' : '0',
          },
        },
      },
    };
    await mkdir(dir, { recursive: true });
    const dest = path.join(dir, `mcp-${agent.id}-${randomUUID()}.json`);
    await writeFile(dest, JSON.stringify(cfg), { mode: 0o600, flag: 'wx' });
    await chmod(dest, 0o600);
    return { file: dest, tools: mcpToolNames(providers, data.writes === true) };
  }

  function saveServiceAccount(raw) {
    const sa = raw && typeof raw === 'object' ? raw : null;
    if (!sa || sa.type !== 'service_account' || !/^[\w.+-]+@[\w.-]+\.iam\.gserviceaccount\.com$/.test(sa.client_email || '') || !String(sa.private_key || '').includes('BEGIN PRIVATE KEY')) {
      throw fail('Servis hesabı JSON-u oxunmadı. Google Cloud-dan endirilən açar faylını seçin (type: service_account).');
    }
    return update(async data => {
      data.google = {
        ...(data.google || {}),
        method: data.google?.refreshToken ? data.google.method : 'service-account',
        email: data.google?.email || sa.client_email,
        serviceAccount: { type: 'service_account', client_email: sa.client_email, private_key: sa.private_key, project_id: clip(sa.project_id, 80) },
      };
      return publicView(data);
    });
  }

  function beginOAuth({ clientId, clientSecret, services, redirectUri }) {
    const wanted = [...new Set((services || []).filter(id => ['gsc', 'ga4', 'ads'].includes(id)))];
    if (!CLIENT_ID.test(clientId || '')) throw fail('Client ID *.apps.googleusercontent.com şəklində olmalıdır');
    if (!secretOk(clientSecret || '')) throw fail('Client Secret formatını yoxlayın (boşluqsuz)');
    if (!wanted.length) throw fail('Ən azı Search Console, Analytics və ya Ads seçin');
    let redirect;
    try { redirect = new URL(redirectUri); } catch { throw fail('Yönləndirmə ünvanı düzgün deyil'); }
    if (!['127.0.0.1', 'localhost'].includes(redirect.hostname) || redirect.protocol !== 'http:') throw fail('Giriş yalnız bu kompüterə qayıdır');
    const verifier = randomBytes(32).toString('base64url');
    const challenge = sha256(verifier);
    const state = randomBytes(24).toString('hex');
    pendingOauth.set(state, { verifier, services: wanted, redirectUri: redirect.toString(), exp: now() + 10 * 60_000 });
    return update(async data => {
      data.google = { ...(data.google || {}), clientId, clientSecret, method: 'oauth' };
      const scopes = [EMAIL_SCOPE, ...wanted.map(id => SCOPES[id])];
      if (data.writes === true && wanted.includes('gsc')) scopes.push(GSC_WRITE_SCOPE);
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.searchParams.set('client_id', clientId);
      url.searchParams.set('redirect_uri', redirect.toString());
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('scope', scopes.join(' '));
      url.searchParams.set('access_type', 'offline');
      url.searchParams.set('prompt', 'consent');
      url.searchParams.set('state', state);
      url.searchParams.set('code_challenge', challenge);
      url.searchParams.set('code_challenge_method', 'S256');
      return { url: url.toString() };
    });
  }

  async function finishOAuth({ code, state, error }) {
    if (error) throw fail(explainGoogleError(0, { error, error_description: '' }));
    const saved = pendingOauth.get(state || '');
    pendingOauth.delete(state || '');
    if (!saved || saved.exp <= now()) throw fail('Giriş vaxtı bitib və ya artıq istifadə olunub. Yenidən «Google-a qoşul» basın.');
    if (!secretOk(code || '') && !/^[\w\-./]{8,512}$/.test(code || '')) throw fail('Google kodu oxunmadı');
    const data = await read();
    const g = data.google || {};
    const { response, payload } = await callJson('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code, client_id: g.clientId, client_secret: g.clientSecret, redirect_uri: saved.redirectUri,
        grant_type: 'authorization_code', code_verifier: saved.verifier,
      }),
    });
    if (!response.ok || !secretOk(payload?.refresh_token || '') && !secretOk(payload?.access_token || '')) {
      throw fail(explainGoogleError(response.status, payload));
    }
    if (!secretOk(payload.refresh_token || '')) throw fail('Google yeniləmə tokeni qaytarmadı. Pəncərədə bütün icazələri qəbul edin və bir də qoşulun (prompt=consent).');
    const scopes = String(payload.scope || saved.services.map(id => SCOPES[id]).join(' ')).split(/\s+/).filter(Boolean);
    let email = g.email || '';
    if (secretOk(payload.access_token || '')) {
      const info = await callJson('https://www.googleapis.com/oauth2/v2/userinfo', { headers: authHeader(payload.access_token) });
      if (info.response.ok && info.payload?.email) email = info.payload.email;
    }
    await update(async current => {
      current.google = { ...(current.google || {}), method: 'oauth', refreshToken: payload.refresh_token, scopes, email: email || current.google?.email || '' };
    });
    return { ok: true, email };
  }

  async function discover() {
    const data = await read();
    const out = { gsc: [], ga4: [], ads: [], errors: {} };
    if (!(data.google?.refreshToken || data.google?.serviceAccount)) {
      out.errors.google = 'Əvvəl Google girişini və ya servis hesabını qoşun';
      return out;
    }
    try {
      const token = await bearer(data, 'gsc');
      const payload = await google('https://www.googleapis.com/webmasters/v3/sites', { headers: authHeader(token) }, { email: emailOf(data) });
      out.gsc = (payload.siteEntry || []).map(site => ({ siteUrl: site.siteUrl, permission: site.permissionLevel || '' })).slice(0, 50);
    } catch (error) { out.errors.gsc = error.message; }
    try {
      const token = await bearer(data, 'ga4');
      const payload = await google('https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=50', { headers: authHeader(token) }, { email: emailOf(data) });
      for (const account of payload.accountSummaries || []) {
        for (const property of account.propertySummaries || []) {
          const propertyId = String(property.property || '').replace('properties/', '');
          if (DIGITS.test(propertyId)) out.ga4.push({ propertyId, label: clip(property.displayName, 120), account: clip(account.displayName, 120) });
        }
      }
      out.ga4 = out.ga4.slice(0, 50);
    } catch (error) { out.errors.ga4 = error.message; }
    if (!data.google?.refreshToken || !data.ads?.developerToken) {
      out.errors.ads = !data.ads?.developerToken ? 'Google Ads üçün developer token lazımdır' : 'Google Ads üçün OAuth girişi lazımdır';
    } else try {
      const token = await bearer(data, 'ads');
      const headers = { ...authHeader(token), 'developer-token': data.ads.developerToken };
      const payload = await google(`https://googleads.googleapis.com/${ADS_API}/customers:listAccessibleCustomers`, { headers }, { email: emailOf(data) });
      for (const name of (payload.resourceNames || []).slice(0, 15)) {
        const customerId = String(name).replace('customers/', '');
        if (!DIGITS.test(customerId)) continue;
        let label = customerId;
        try {
          const described = await adsSearch(data, { customerId, loginCustomerId: '' }, 'SELECT customer.descriptive_name FROM customer LIMIT 1');
          label = described.results?.[0]?.customer?.descriptiveName || customerId;
        } catch { /* ad bəzi hesablarda ad oxunmur, identifikator kifayətdir */ }
        out.ads.push({ customerId, label: clip(label, 120) });
      }
    } catch (error) { out.errors.ads = error.message; }
    return out;
  }

  function select(input) {
    const has = key => Array.isArray(input?.[key]);
    const gsc = has('gsc') ? [...new Set(input.gsc.map(v => String(v || '').trim()))] : null;
    if (gsc && (gsc.length > 10 || gsc.some(v => !SITE.test(v)))) throw fail('Search Console saytı sc-domain:example.com və ya https://example.com/ şəklində olmalıdır');
    const ga4 = has('ga4') ? input.ga4.map(row => ({ propertyId: String(row.propertyId || '').trim(), label: clip(row.label, 120) })) : null;
    if (ga4 && (ga4.length > 10 || ga4.some(row => !DIGITS.test(row.propertyId)))) throw fail('GA4 property yalnız rəqəmlərdən ibarət olmalıdır');
    const ads = has('ads') ? input.ads.map(row => ({
      customerId: String(row.customerId || '').replace(/-/g, ''),
      loginCustomerId: String(row.loginCustomerId || '').replace(/-/g, ''),
      label: clip(row.label, 120),
    })) : null;
    if (ads && (ads.length > 10 || ads.some(row => !/^\d{10}$/.test(row.customerId) || (row.loginCustomerId && !/^\d{10}$/.test(row.loginCustomerId))))) {
      throw fail('Google Ads müştəri identifikatoru 10 rəqəm olmalıdır (məs. 123-456-7890)');
    }
    if (!gsc && !ga4 && !ads) throw fail('Saxlamaq üçün sayt, property və ya müştəri seçin');
    return update(async data => {
      if (gsc) data.gsc = gsc;
      if (ga4) data.ga4 = ga4;
      if (ads) data.ads = { ...(data.ads || {}), customers: ads };
      return publicView(data);
    });
  }

  function saveAdsToken(developerToken) {
    if (!/^[A-Za-z0-9_\-]{10,80}$/.test(developerToken || '')) throw fail('Developer token formatını yoxlayın (API Mərkəzindəki dəyər, boşluqsuz)');
    return update(async data => {
      data.ads = { ...(data.ads || {}), developerToken, customers: data.ads?.customers || [] };
      return publicView(data);
    });
  }

  function saveMeta(input) {
    if (input?.action === 'disconnect') return update(async data => { delete data.meta; return publicView(data); });
    const adAccountId = String(input?.adAccountId || '').replace(/^act_/, '');
    if (!DIGITS.test(adAccountId)) throw fail('Meta reklam hesabı act_ ilə və ya yalnız rəqəmlə yazılır');
    if (!secretOk(input?.accessToken || '')) throw fail('Meta tokeninin formatını yoxlayın');
    return update(async data => {
      data.meta = { accessToken: input.accessToken, adAccountId, version: META_VERSION };
      return publicView(data);
    });
  }

  function saveTikTok(input) {
    if (input?.action === 'disconnect') return update(async data => { delete data.tiktok; return publicView(data); });
    if (!DIGITS.test(String(input?.advertiserId || ''))) throw fail('TikTok advertiser identifikatoru yalnız rəqəm olmalıdır');
    if (!secretOk(input?.accessToken || '')) throw fail('TikTok tokeninin formatını yoxlayın');
    return update(async data => {
      data.tiktok = { accessToken: input.accessToken, advertiserId: String(input.advertiserId) };
      return publicView(data);
    });
  }

  function saveSettings(input) {
    return update(async data => {
      if (Object.hasOwn(input || {}, 'writes')) data.writes = input.writes === true;
      if (input?.access && typeof input.access === 'object') {
        data.access = data.access || {};
        for (const [id, list] of Object.entries(input.access)) {
          if (!/^[a-z0-9_-]{1,40}$/.test(id)) throw fail('İşçi identifikatoru düzgün deyil');
          if (list == null) delete data.access[id];
          else if (!Array.isArray(list) || list.some(item => !PROVIDERS.includes(item))) throw fail('İşçinin hesab siyahısı düzgün deyil');
          else data.access[id] = [...new Set(list)];
        }
      }
      return publicView(data);
    });
  }

  function disconnect(provider) {
    return update(async data => {
      if (provider === 'google') data.google = {};
      else if (provider === 'gsc') data.gsc = [];
      else if (provider === 'ga4') data.ga4 = [];
      else if (provider === 'ads') data.ads = { customers: [] };
      else if (provider === 'meta') delete data.meta;
      else if (provider === 'tiktok') delete data.tiktok;
      else throw fail('Hesab tanınmadı');
      return publicView(data);
    });
  }

  async function approve(id) {
    if (!/^[0-9a-f-]{36}$/.test(id || '')) throw fail('Təsdiq tapılmadı', 404);
    let item = null;
    await update(async data => {
      if (data.writes !== true) throw fail('Yazma bağlıdır', 403);
      const index = (data.pending || []).findIndex(row => row.id === id);
      if (index < 0) throw fail('Təsdiq gözləyən əməliyyat tapılmadı', 404);
      item = data.pending[index];
      data.pending.splice(index, 1);
    });
    try {
      return { ok: true, result: await executeWrite(await read(), item) };
    } catch (error) {
      await update(async data => { data.pending = [...(data.pending || []), item].slice(-20); });
      throw error;
    }
  }
  function reject(id) {
    return update(async data => {
      const before = (data.pending || []).length;
      data.pending = (data.pending || []).filter(row => row.id !== id);
      if (data.pending.length === before) throw fail('Təsdiq gözləyən əməliyyat tapılmadı', 404);
      return publicView(data);
    });
  }

  async function handle({ method, pathname, query, body: input, local, authorization, team, redirectUri, browser = false }) {
    if (!pathname.startsWith('/api/connections')) return null;
    if (!local) return { status: 403, body: { error: 'Hesabları yalnız ofisin kompüterindən qoşmaq olar' } };
    if (Array.isArray(team)) roster = team;
    if (ownerPost(pathname, method)) {
      if (!browser) return { status: 403, body: { error: 'Bunu yalnız ayarlar səhifəsindən etmək olar' } };
      if (!await confirm(pathname)) return { status: 403, body: { error: 'Rəhbər təsdiq etmədi. Ekrandakı pəncərədən İcazə ver seçin' } };
    }
    try {
      if (pathname === '/api/connections/oauth/callback' && method === 'GET') {
        await finishOAuth({ code: query.get('code'), state: query.get('state'), error: query.get('error') });
        return { status: 302, redirect: '/setup.html?hesab=ok' };
      }
      if (pathname === '/api/connections/tool' && method === 'POST') {
        const agentId = agentFromAuth(authorization);
        if (!agentId) return { status: 401, body: { error: 'Hesabat icazəsinin vaxtı bitib' } };
        const name = String(input?.name || '');
        const args = input?.arguments && typeof input.arguments === 'object' ? input.arguments : {};
        const member = roster.find(row => row.id === agentId);
        const result = await tool(member ? { id: member.id, role: member.role, skills: member.skills } : { id: agentId }, name, args);
        return { status: 200, body: result, pending: result.approval === 'pending' ? { id: result.id, agentId, action: result.action } : null };
      }
      if (method === 'GET' && pathname === '/api/connections') {
        if (query.get('probe') === '1') {
          if (!browser) return { status: 403, body: { error: 'Yoxlamanı yalnız ayarlar səhifəsindən etmək olar' } };
          await doctor();
        }
        return { status: 200, body: publicView(await read(), team) };
      }
      if (method !== 'POST') return { status: 405, body: { error: 'Bu üsul dəstəklənmir' } };
      if (pathname === '/api/connections/doctor') return { status: 200, body: await doctor() };
      if (pathname === '/api/connections/google/start') return { status: 200, body: await beginOAuth({ ...input, redirectUri }) };
      if (pathname === '/api/connections/google/service-account') return { status: 200, body: await saveServiceAccount(input?.serviceAccount) };
      if (pathname === '/api/connections/discover') return { status: 200, body: await discover() };
      if (pathname === '/api/connections/select') return { status: 200, body: await select(input) };
      if (pathname === '/api/connections/ads-token') return { status: 200, body: await saveAdsToken(input?.developerToken) };
      if (pathname === '/api/connections/meta') return { status: 200, body: await saveMeta(input) };
      if (pathname === '/api/connections/tiktok') return { status: 200, body: await saveTikTok(input) };
      if (pathname === '/api/connections/settings') return { status: 200, body: await saveSettings(input) };
      if (pathname === '/api/connections/disconnect') return { status: 200, body: await disconnect(input?.provider) };
      if (pathname === '/api/connections/approve') return { status: 200, body: await approve(input?.id) };
      if (pathname === '/api/connections/reject') return { status: 200, body: await reject(input?.id) };
      return { status: 404, body: { error: 'Tapılmadı' } };
    } catch (error) {
      if (pathname === '/api/connections/oauth/callback') {
        return { status: 302, redirect: '/setup.html?hesab=xeta&mesaj=' + encodeURIComponent(scrub(error.message || 'Giriş alınmadı')) };
      }
      return { status: error.code || 500, body: { error: error.message || 'Hesab əməliyyatı alınmadı' } };
    }
  }

  return {
    file, read, view: async team => publicView(await read(), team), doctor, tool, brief, readyFor,
    beginOAuth, finishOAuth, saveServiceAccount, discover, select, saveAdsToken, saveMeta, saveTikTok,
    saveSettings, disconnect, approve, reject, writeMcpConfig, issueToken, agentFromAuth, handle,
  };
}

function validateWrite(name, args) {
  if (name === 'gsc_submit_sitemap' && !/^https:\/\/[^\s<>]{8,300}$/.test(String(args?.sitemapUrl || ''))) throw fail('Sitemap ünvanı https ilə olmalıdır');
  if (name === 'ads_set_status' && !['PAUSED', 'ENABLED'].includes(args?.status)) throw fail('Status yalnız PAUSED və ya ENABLED ola bilər');
  if (name === 'ads_set_budget' && !(Number(args?.amount) > 0)) throw fail('Büdcə məbləği düzgün deyil');
  if ((name === 'ads_set_status' || name === 'ads_set_budget') && !/^\d{1,20}$/.test(String(args?.campaignId || ''))) throw fail('Kampaniya identifikatoru düzgün deyil');
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const file = path.join(process.env.OUT_DIR || path.join(process.cwd(), 'outputs'), 'marketing-accounts.json');
  const accounts = createMarketingAccounts(file);
  const report = await accounts.doctor();
  console.log(formatDoctor(report));
  process.exit(report.items.some(item => item.status === 'error') ? 1 : 0);
}
