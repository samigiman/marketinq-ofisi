import { validReportDay } from './kpi.mjs';

const currencyCodes = new Set(Intl.supportedValuesOf('currency'));
export const kpiProviderDefinitions = {
  analytics: { label: 'Google Analytics 4', id: 'KPI_GA4_PROPERTY_ID', token: 'KPI_GA4_ACCESS_TOKEN' },
  instagram: { label: 'Instagram Professional', id: 'KPI_INSTAGRAM_USER_ID', token: 'KPI_INSTAGRAM_ACCESS_TOKEN' },
  meta: { label: 'Meta Ads', id: 'KPI_META_ACCOUNT_ID', token: 'KPI_META_ACCESS_TOKEN' },
  google: { label: 'Google Ads', id: 'KPI_GOOGLE_ADS_CUSTOMER_ID', token: 'KPI_GOOGLE_ADS_ACCESS_TOKEN', extra: 'KPI_GOOGLE_ADS_DEVELOPER_TOKEN' },
  tiktok: { label: 'TikTok Ads', id: 'KPI_TIKTOK_ADVERTISER_ID', token: 'KPI_TIKTOK_ACCESS_TOKEN' },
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
  } else if (provider === 'meta') {
    const version = env.KPI_META_API_VERSION;
    if (!/^v\d+\.\d+$/.test(version || '')) throw error('KPI_META_API_VERSION təyin edilməlidir', 409);
    const query = new URLSearchParams({ fields: 'reach,impressions,clicks,spend,account_currency,actions', level: scope ? 'campaign' : 'account',
      time_range: JSON.stringify({ since: start, until: end }) });
    const result = await send(`https://graph.facebook.com/${version}/${scope || 'act_' + id}/insights?${query}`, { headers: bearer });
    const row = result.data?.[0] || {};
    metrics.reach = stats(row.reach);
    metrics.impressions = stats(row.impressions);
    metrics.clicks = stats(row.clicks);
    metrics.cost = stats(row.spend);
    if (env.KPI_META_CONVERSION_ACTION) metrics.attributedConversions = stats(row.actions?.find(action => action.action_type === env.KPI_META_CONVERSION_ACTION)?.value);
    currency = row.account_currency;
  } else if (provider === 'google') {
    const version = env.KPI_GOOGLE_ADS_API_VERSION || 'v26';
    if (!/^v\d+$/.test(version)) throw error('Google Ads API versiyası yanlışdır');
    const headers = { ...bearer, 'developer-token': env[source.extra] };
    if (/^\d{1,24}$/.test(env.KPI_GOOGLE_ADS_MANAGER_ID || '')) headers['login-customer-id'] = env.KPI_GOOGLE_ADS_MANAGER_ID;
    const where = `segments.date BETWEEN '${start}' AND '${end}'${scope ? ` AND campaign.id = ${scope}` : ''}`;
    const query = `SELECT customer.currency_code, metrics.impressions, metrics.clicks, metrics.conversions, metrics.cost_micros FROM ${scope ? 'campaign' : 'customer'} WHERE ${where}`;
    const response = await send(`https://googleads.googleapis.com/${version}/customers/${id}/googleAds:search`, { method: 'POST', headers, body: { query } });
    const row = response.results?.[0];
    metrics.impressions = stats(row?.metrics?.impressions);
    metrics.clicks = stats(row?.metrics?.clicks);
    metrics.attributedConversions = stats(row?.metrics?.conversions);
    const micros = stats(row?.metrics?.costMicros);
    metrics.cost = micros == null ? null : micros / 1e6;
    currency = row?.customer?.currencyCode;
  } else {
    const query = new URLSearchParams({ advertiser_id: id, service_type: 'AUCTION', report_type: 'BASIC', data_level: scope ? 'AUCTION_CAMPAIGN' : 'AUCTION_ADVERTISER',
      dimensions: JSON.stringify([scope ? 'campaign_id' : 'advertiser_id']), metrics: JSON.stringify(['spend', 'reach', 'impressions', 'clicks', 'conversion']),
      start_date: start, end_date: end, page: '1', page_size: '1' });
    if (scope) query.set('filtering', JSON.stringify([{ field_name: 'campaign_ids', filter_type: 'IN', filter_value: JSON.stringify([scope]) }]));
    const result = await send(`https://business-api.tiktok.com/open_api/v1.3/report/integrated/get/?${query}`, { headers: { 'access-token': token } });
    if (result.code !== 0) throw error('TikTok Ads hesabat sorğusunu qəbul etmədi', 502);
    const row = result.data?.list?.[0]?.metrics || {};
    metrics.reach = stats(row.reach);
    metrics.impressions = stats(row.impressions);
    metrics.clicks = stats(row.clicks);
    metrics.attributedConversions = stats(row.conversion);
    metrics.cost = stats(row.spend);
    currency = env.KPI_TIKTOK_CURRENCY;
  }
  if ((metrics.cost !== null || metrics.revenue !== null) && !currencyCodes.has(currency)) {
    throw error(`${source.label} hesabatının valyuta kodu müəyyən edilmədi`, 422);
  }
  if (Object.values(metrics).every(value => value === null)) throw error(`${source.label} bu dövr üçün ölçülmüş məlumat qaytarmadı`, 422);
  return { source: `${source.label}${scope ? ' · ' + scope.slice(0, 75) : ''}`, provider, periodStart: start, periodEnd: end, currency: currency || null, metrics };
}
