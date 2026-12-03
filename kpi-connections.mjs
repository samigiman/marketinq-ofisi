import { createHash, randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { fetchKpiSource, kpiProviderDefinitions, kpiSources } from './kpi-sources.mjs';

const fail = (message, code = 400) => Object.assign(new Error(message), { code });
const fields = {
  analytics: [
    { name: 'clientId', label: 'OAuth Client ID', secret: false, pattern: /^[\w.-]+\.apps\.googleusercontent\.com$/ },
    { name: 'clientSecret', label: 'OAuth Client Secret', secret: true },
    { name: 'refreshToken', label: 'OAuth Refresh Token', secret: true },
  ],
  instagram: [{ name: 'version', label: 'Graph API', env: 'KPI_INSTAGRAM_API_VERSION', fallback: 'v27.0', pattern: /^v\d+\.\d+$/ }],
  meta: [
    { name: 'version', label: 'Graph API', env: 'KPI_META_API_VERSION', fallback: 'v27.0', pattern: /^v\d+\.\d+$/ },
    { name: 'action', label: 'Conversion action', env: 'KPI_META_CONVERSION_ACTION', pattern: /^[\w.:-]{1,80}$/ },
  ],
  google: [
    { name: 'developerToken', label: 'Developer Token', env: 'KPI_GOOGLE_ADS_DEVELOPER_TOKEN', secret: true },
    { name: 'managerId', label: 'Manager account ID', env: 'KPI_GOOGLE_ADS_MANAGER_ID', pattern: /^\d{1,24}$/ },
    { name: 'version', label: 'Google Ads API', env: 'KPI_GOOGLE_ADS_API_VERSION', fallback: 'v26', pattern: /^v\d+$/ },
  ],
  tiktok: [{ name: 'currency', label: 'Currency (ISO)', env: 'KPI_TIKTOK_CURRENCY', pattern: /^[A-Z]{3}$/ }],
};
const accountLabels = { analytics: 'GA4 Property ID', instagram: 'Instagram User ID', meta: 'Ad Account ID', google: 'Customer ID', tiktok: 'Advertiser ID' };
const acceptableSecret = value => value && value.length <= 4096 && !/[\s\u0000-\u001f]/.test(value);
const bakuDay = timestamp => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Baku', dateStyle: 'short' }).format(timestamp);
const SYNC_RETRY_MS = 30 * 60_000;

export function createKpiConnections(file, { env = process.env, fetchImpl = fetch } = {}) {
  const tokenCache = new Map(), attempts = new Map();
  let writing = Promise.resolve();
  const read = async () => {
    try { return JSON.parse(await readFile(file, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
  };

  function providerEnvironment(provider, entry) {
    if (!entry) return env;
    const def = kpiProviderDefinitions[provider];
    const options = Object.fromEntries(fields[provider].filter(field => field.env)
      .map(field => [field.env, entry[field.name] || field.fallback || env[field.env]]));
    return { ...env, ...options, [def.id]: entry.account, [def.token]: entry.token || env[def.token] };
  }

  function hasRefresh(entry) {
    return !!(entry?.clientId && entry?.clientSecret && entry?.refreshToken);
  }

  async function list() {
    const values = await read();
    return kpiSources(env).map(source => {
      const entry = values[source.id];
      const fallback = providerEnvironment(source.id, entry);
      const connected = entry ? kpiSources(fallback).find(item => item.id === source.id).available || hasRefresh(entry) : source.available;
      return {
        ...source, available: connected, saved: !!entry, account: entry?.account || '',
        daily: entry?.daily === true, accountLabel: accountLabels[source.id],
        options: fields[source.id].map(({ name, label, secret, fallback }) =>
          ({ name, label, secret: !!secret, value: secret ? '' : entry?.[name] || fallback || '' })),
      };
    });
  }

  function change(input) {
    const provider = input?.provider;
    if (!Object.hasOwn(fields, provider)) return Promise.reject(fail('Mənbə tanınmadı'));
    const next = writing.then(async () => {
      const values = await read();
      if (input.action === 'disconnect') {
        delete values[provider];
      } else {
        const before = values[provider] || {};
        const account = String(input.account || '').replace(/-/g, '').trim();
        if (!/^\d{1,24}$/.test(account)) throw fail('Hesab identifikatoru yalnız rəqəmlərdən ibarət olmalıdır');
        const entry = { account, daily: input.daily === true };
        const token = String(input.token || (before.account === account ? before.token || '' : '')).trim();
        if (token && !acceptableSecret(token)) throw fail('Giriş tokeninin formatını yoxlayın');
        if (token) entry.token = token;
        for (const field of fields[provider]) {
          const value = String(input.options?.[field.name] || (field.secret && before.account === account ? before[field.name] || '' : '') || field.fallback || '').trim();
          if (value && ((field.pattern && !field.pattern.test(value)) || (field.secret && !acceptableSecret(value)))) {
            throw fail(`${field.label} formatını yoxlayın`);
          }
          if (value) entry[field.name] = value;
        }
        if (!token && !(provider === 'analytics' && hasRefresh(entry))) throw fail('Giriş tokeni və ya GA4 yeniləmə məlumatları lazımdır');
        if (provider === 'analytics' && [entry.clientId, entry.clientSecret, entry.refreshToken].some(Boolean) && !hasRefresh(entry)) throw fail('GA4 yeniləməsi üçün bütün OAuth sahələrini doldurun');
        if (provider === 'google' && !entry.developerToken) throw fail('Google Ads Developer Token tələb edir');
        if (provider === 'tiktok' && !entry.currency) throw fail('TikTok hesabatı üçün hesaba aid valyuta kodunu yazın');
        values[provider] = entry;
      }
      const temp = file + '.' + randomUUID() + '.tmp';
      try {
        await writeFile(temp, JSON.stringify(values, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
        await rename(temp, file);
      } catch (error) {
        await unlink(temp).catch(() => {});
        throw error;
      }
      tokenCache.delete(provider); attempts.delete(provider);
      return list();
    });
    writing = next.catch(() => {});
    return next;
  }

  async function refreshGoogle(entry) {
    const signature = createHash('sha256').update(JSON.stringify([entry.clientId, entry.clientSecret, entry.refreshToken])).digest('hex');
    const saved = tokenCache.get('analytics');
    if (saved?.signature === signature && saved.until > Date.now()) return saved.token;
    let response;
    try {
      response = await fetchImpl('https://oauth2.googleapis.com/token', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
        body: new URLSearchParams({ client_id: entry.clientId, client_secret: entry.clientSecret,
          refresh_token: entry.refreshToken, grant_type: 'refresh_token' }),
      });
    } catch { throw fail('Google Analytics girişini yeniləmək olmadı', 502); }
    const token = response.ok ? await response.json().catch(() => null) : null;
    if (!acceptableSecret(token?.access_token)) throw fail('Google Analytics yeniləmə tokenini qəbul etmədi', 502);
    tokenCache.set('analytics', { signature, token: token.access_token, until: Date.now() + Math.max(0, Number(token.expires_in) - 60) * 1000 });
    return token.access_token;
  }

  async function sync(input, options = {}) {
    const values = await read();
    const provider = input?.provider;
    const entry = Object.hasOwn(values, provider) ? values[provider] : null;
    let currentEnv = providerEnvironment(provider, entry);
    if (provider === 'analytics' && hasRefresh(entry)) {
      currentEnv = { ...currentEnv, [kpiProviderDefinitions.analytics.token]: await refreshGoogle(entry) };
    }
    return fetchKpiSource(input, { ...options, env: currentEnv, fetchImpl });
  }

  async function collectDue(history, now = Date.now()) {
    const connections = (await list()).filter(item => item.available && item.daily);
    const end = bakuDay(now - 86_400_000);
    const start = bakuDay(now - 7 * 86_400_000);
    const fresh = [];
    for (const connection of connections) {
      const provider = connection.id;
      const previous = attempts.get(provider);
      if ((previous?.end === end && (previous.running || previous.done || now < previous.retryAt)) ||
          history.some(report => report.provider === provider && report.periodStart === start && report.periodEnd === end && !report.campaignId)) continue;
      const attempt = { end, running: true, done: false, retryAt: now + SYNC_RETRY_MS };
      attempts.set(provider, attempt);
      try { fresh.push(await sync({ provider, start, end })); attempt.done = true; }
      catch (error) { console.warn(`${connection.label}: ${error.message}`); }
      finally { attempt.running = false; }
    }
    return fresh;
  }

  return { list, change, sync, collectDue };
}
