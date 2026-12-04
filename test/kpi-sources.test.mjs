import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchKpiSource, kpiSources, kpiProviderDefinitions } from '../kpi-sources.mjs';

const period = { start: '2026-11-01', end: '2026-11-30' };
const environment = {
  KPI_GA4_PROPERTY_ID: '123', KPI_GA4_ACCESS_TOKEN: 'fake-ga',
  KPI_INSTAGRAM_USER_ID: '456', KPI_INSTAGRAM_ACCESS_TOKEN: 'fake-ig',
};

test('KPI mənbələri yalnız orqanikdir: reklam kabinetlərinə qoşulma yoxdur', async () => {
  assert.deepEqual(Object.keys(kpiProviderDefinitions).sort(), ['analytics', 'instagram']);
  assert.deepEqual(kpiSources(environment).map(s => s.id).sort(), ['analytics', 'instagram']);
  const rejectFetch = () => { throw new Error('Sorğu göndərilməməlidir'); };
  for (const provider of ['meta', 'google', 'tiktok']) {
    await assert.rejects(fetchKpiSource({ provider, ...period }, { env: { ...environment, KPI_META_ACCOUNT_ID: '1', KPI_META_ACCESS_TOKEN: 'x' }, fetchImpl: rejectFetch }), { code: 409 }, provider);
  }
});

test('Google Analytics hesabatı: ziyarət və gəlir, kampaniya filtri, təhlükəsiz sorğu', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push([new URL(url), options]);
    return Response.json({ rows: [{ metricValues: [{ value: '52' }, { value: '3' }, { value: '99.95' }] }], metadata: { currencyCode: 'AZN' } });
  };
  const analytics = await fetchKpiSource({ provider: 'analytics', scope: 'Novruz', ...period }, { env: environment, linked: true, fetchImpl });
  assert.equal(analytics.metrics.visits, 52);
  assert.equal(analytics.metrics.revenue, 99.95);
  assert.equal(JSON.parse(calls[0][1].body).dimensionFilter.filter.stringFilter.value, 'Novruz');
  for (const [url, options] of calls) {
    assert.match(url.protocol, /^https:$/);
    assert.equal(options.redirect, 'error');
    assert.doesNotMatch(url.href, /fake-/);
  }
});

test('KPI sinxronizasiyası düzgün dövr tələb edir; Instagram kampaniya filtri qəbul etmir', async () => {
  const rejectFetch = () => { throw new Error('Sorğu bu mərhələyə çatmamalıdır'); };
  await assert.rejects(fetchKpiSource({ provider: 'analytics', ...period, end: '2026-02-31' }, { env: environment, fetchImpl: rejectFetch }), { code: 400 });
  await assert.rejects(fetchKpiSource({ provider: 'instagram', scope: '888', ...period }, { env: environment, fetchImpl: rejectFetch }), { code: 400 });
});
