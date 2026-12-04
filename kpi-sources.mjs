import { validReportDay } from './kpi.mjs';

const currencyCodes = new Set(Intl.supportedValuesOf('currency'));
// Yalnız orqanik mənbələr (sayt analitikası və Instagram hesabı). Reklam kabinetlərinə qoşulma yoxdur.
export const kpiProviderDefinitions = {
  analytics: { label: 'Google Analytics 4', id: 'KPI_GA4_PROPERTY_ID', token: 'KPI_GA4_ACCESS_TOKEN' },
  instagram: { label: 'Instagram Professional', id: 'KPI_INSTAGRAM_USER_ID', token: 'KPI_INSTAGRAM_ACCESS_TOKEN' },
};
const sources = kpiProviderDefinitions;
const stats = value => {
  if (value == null || value === '' || !/^-?\d+(?:\.\d+)?$/.test(String(value))) return null;
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER ? n : null;
};
const error = (message, code = 400) => Object.assign(new Error(message), { code });
const configured = (source, env) => /^\d{1,24}$/.test(env[source.id] || '') && !!env[source.token] && (!source.extra || !!env[source.extra]);
export const kpiSources = (env = process.env) => Object.entries(sources).map(([id, source]) =>
  ({ id, label: source.label, available: configured(source, env) }));

export async function fetchKpiSource(input, { linked = false, env = process.env, fetchImpl = fetch } = {}) {
  const { provider, start, end } = input || {};
  const source = Object.hasOwn(sources, provider) && sources[provider];
  if (!source || !configured(source, env)) throw error('Bu KPI mənbəyi kompüterdə qoşulmayıb', 409);
  if (!validReportDay(start) || !validReportDay(end) || start > end) throw error('Düzgün hesabat dövrü seçin');
  const scope = String(input.scope || '').trim();
  if (provider === 'instagram' && (scope || linked)) throw error('Instagram hesabının göstəriciləri bütün hesab üçündür. Kampaniya filtrini təmizləyin.');
  if (linked && !scope) throw error('Bu hesabatı ofis kampaniyasına bağlamaq üçün platformadakı kampaniyanı göstərin');
  if (scope && (provider === 'analytics' ? scope.length > 120 : !/^\d{1,24}$/.test(scope))) throw error('Kampaniya adı və ya identifikatoru düzgün deyil');
  const id = env[source.id], token = env[source.token];
  const send = async (url, { method = 'GET', headers = {}, body } = {}) => {
    let response;
    try {
      response = await fetchImpl(url, { method, headers: { accept: 'application/json', ...headers, ...(body && { 'content-type': 'application/json' }) },
        ...(body && { body: JSON.stringify(body) }), redirect: 'error', signal: AbortSignal.timeout(20000) });
    } catch {
      throw error(`${source.label} ilə əlaqə alınmadı`, 502);
    }
    if (!response.ok) throw error(`${source.label} hesabatı qaytarmadı (HTTP ${response.status})`, 502);
    try { return await response.json(); }
    catch { throw error(`${source.label} hesabat formatı oxunmadı`, 502); }
  };
  const bearer = { authorization: `Bearer ${token}` };
  const metrics = { reach: null, visits: null, inquiries: null, conversions: null, cost: null, revenue: null,
    impressions: null, clicks: null, attributedConversions: null };
  let currency;
  if (provider === 'analytics') {
    const names = ['sessions', 'keyEvents', 'totalRevenue'];
    const request = { dateRanges: [{ startDate: start, endDate: end }], metrics: names.map(name => ({ name })) };
    if (scope) request.dimensionFilter = { filter: { fieldName: 'sessionCampaignName', stringFilter: { matchType: 'EXACT', value: scope } } };
    const result = await send(`https://analyticsdata.googleapis.com/v1beta/properties/${id}:runReport`, { method: 'POST', headers: bearer, body: request });
    const values = result.rows?.[0]?.metricValues || [];
    [metrics.visits, metrics.attributedConversions, metrics.revenue] = values.map(row => stats(row.value)).concat([null, null, null]);
    currency = result.metadata?.currencyCode;
  } else if (provider === 'instagram') {
    const version = env.KPI_INSTAGRAM_API_VERSION || 'v27.0';
    if (!/^v\d+\.\d+$/.test(version)) throw error('Instagram API versiyası yanlışdır');
    const since = Math.floor(Date.parse(start + 'T00:00:00+04:00') / 1000);
    const until = Math.floor(Date.parse(end + 'T00:00:00+04:00') / 1000) + 86_400;
    if (until - since > 30 * 86_400) throw error('Instagram üçün ən çox 30 günlük dövr seçin');
    const query = new URLSearchParams({ metric: 'reach,views,total_interactions', period: 'day', metric_type: 'total_value', since, until });
    const result = await send(`https://graph.facebook.com/${version}/${id}/insights?${query}`, { headers: bearer });
    const value = key => {
      const metric = result.data?.find(item => item.name === key);
      return stats(metric?.total_value?.value ?? (metric?.values?.length === 1 ? metric.values[0].value : null));
    };
    metrics.reach = value('reach');
    metrics.views = value('views');
    metrics.interactions = value('total_interactions');
  }
  if ((metrics.cost !== null || metrics.revenue !== null) && !currencyCodes.has(currency)) {
    throw error(`${source.label} hesabatının valyuta kodu müəyyən edilmədi`, 422);
  }
  if (Object.values(metrics).every(value => value === null)) throw error(`${source.label} bu dövr üçün ölçülmüş məlumat qaytarmadı`, 422);
  return { source: `${source.label}${scope ? ' · ' + scope.slice(0, 75) : ''}`, provider, periodStart: start, periodEnd: end, currency: currency || null, metrics };
}
