import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchKpiSource } from '../kpi-sources.mjs';

const period = { start: '2026-11-01', end: '2026-11-30' };
const environment = {
  KPI_GA4_PROPERTY_ID: '123', KPI_GA4_ACCESS_TOKEN: 'fake-ga',
  KPI_META_ACCOUNT_ID: '123', KPI_META_ACCESS_TOKEN: 'fake-meta', KPI_META_API_VERSION: 'v25.0',
  KPI_META_CONVERSION_ACTION: 'purchase',
  KPI_GOOGLE_ADS_CUSTOMER_ID: '123', KPI_GOOGLE_ADS_ACCESS_TOKEN: 'fake-google', KPI_GOOGLE_ADS_DEVELOPER_TOKEN: 'fake-dev',
  KPI_TIKTOK_ADVERTISER_ID: '123', KPI_TIKTOK_ACCESS_TOKEN: 'fake-tiktok', KPI_TIKTOK_CURRENCY: 'AZN',
};

test('KPI oxuma inteqrasiyaları platforma kliklərini ziyarət, konversiyanı satış kimi göstərmir', async () => {
  const fixtures = {
    'analyticsdata.googleapis.com': { rows: [{ metricValues: [{ value: '52' }, { value: '3' }, { value: '99.95' }] }], metadata: { currencyCode: 'AZN' } },
    'graph.facebook.com': { data: [{ reach: '300', clicks: '19', spend: '4.50', account_currency: 'AZN',
      actions: [{ action_type: 'purchase', value: '2' }, { action_type: 'other', value: '17' }] }] },
    'googleads.googleapis.com': { results: [{ customer: { currencyCode: 'AZN' }, metrics: { clicks: '19', costMicros: '4500000', conversions: 1.5 } }] },
    'business-api.tiktok.com': { code: 0, data: { list: [{ metrics: { reach: '300', clicks: '19', spend: '4.50', conversion: '2' } }] } },
  };
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push([new URL(url), options]);
    return Response.json(fixtures[new URL(url).hostname]);
  };
  const get = (provider, scope) => fetchKpiSource({ provider, scope, ...period }, { env: environment, linked: true, fetchImpl });
  const analytics = await get('analytics', 'Novruz');
  assert.equal(analytics.metrics.visits, 52);
  assert.equal(analytics.metrics.revenue, 99.95);
  assert.equal(JSON.parse(calls[0][1].body).dimensionFilter.filter.stringFilter.value, 'Novruz');
  for (const provider of ['meta', 'google', 'tiktok']) {
    const report = await get(provider, '888');
    assert.equal(report.metrics.visits, null);
    assert.equal(report.metrics.conversions, null);
    assert.equal(report.metrics.clicks, 19);
    assert.equal(report.metrics.cost, 4.5);
    assert.equal(report.metrics.attributedConversions, provider === 'google' ? 1.5 : 2);
  }
  assert.match(calls[1][0].pathname, /\/888\/insights$/);
  assert.match(JSON.parse(calls[2][1].body).query, /campaign.id = 888/);
  assert.equal(calls[2][1].headers['developer-token'], 'fake-dev');
  assert.match(calls[3][0].searchParams.get('filtering'), /888/);
  assert.equal(calls[3][1].headers['access-token'], 'fake-tiktok');
  for (const [url, options] of calls) {
    assert.match(url.protocol, /^https:$/);
    assert.equal(options.redirect, 'error');
    assert.doesNotMatch(url.href, /fake-/);
  }
});

test('KPI sinxronizasiyası kampaniya filtri, düzgün dövr və məlum valyuta tələb edir', async () => {
  const rejectFetch = () => { throw new Error('Sorğu bu mərhələyə çatmamalıdır'); };
  await assert.rejects(fetchKpiSource({ provider: 'meta', ...period }, { linked: true, env: environment, fetchImpl: rejectFetch }), { code: 400 });
  await assert.rejects(fetchKpiSource({ provider: 'meta', ...period, end: '2026-02-31' }, { env: environment, fetchImpl: rejectFetch }), { code: 400 });
  await assert.rejects(fetchKpiSource({ provider: 'meta', ...period }, { env: environment, fetchImpl: () =>
    Response.json({ data: [{ spend: '10', account_currency: 'ZZZ' }] }) }), { code: 422 });
});
