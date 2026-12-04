import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createKpiConnections } from '../kpi-connections.mjs';

const oauth = { clientId: 'sample.apps.googleusercontent.com', clientSecret: 'demo-ga-client-secret', refreshToken: 'demo-ga-refresh-token' };
const analytics = { provider: 'analytics', account: '456001', options: oauth, daily: false };
const instagram = { provider: 'instagram', account: '123-456', token: 'demo-ig-access-token', options: { version: 'v27.0' }, daily: true };
const period = { start: '2026-11-27', end: '2026-12-03' };
const gaReport = { rows: [{ metricValues: [{ value: '120' }, { value: '7' }, { value: '435.90' }] }], metadata: { currencyCode: 'AZN' } };
const igReport = { data: [{ name: 'reach', total_value: { value: 210 } }, { name: 'views', total_value: { value: 470 } },
  { name: 'total_interactions', total_value: { value: 33 } }] };

async function connectionsFor(t, fetchImpl) {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-kpi-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'kpi-connections.json');
  return { file, ...createKpiConnections(file, { env: {}, fetchImpl }) };
}

test('KPI əlaqələri paralel saxlanır, sirləri API cavabında gizlədir və fayl yerli sahibə açıq olur', async t => {
  const noFetch = async () => assert.fail('Bağlantını saxlamaq xarici sorğu göndərməməlidir');
  const connections = await connectionsFor(t, noFetch);
  await Promise.all([connections.change(analytics), connections.change(instagram)]);
  const saved = JSON.parse(await readFile(connections.file, 'utf8'));
  assert.equal(saved.analytics.refreshToken, oauth.refreshToken);
  assert.equal(saved.instagram.token, instagram.token);
  assert.equal((await stat(connections.file)).mode & 0o777, 0o600);

  const sources = await connections.list();
  const ga = sources.find(source => source.id === 'analytics');
  assert.equal(ga.available, true);
  assert.equal(ga.account, analytics.account);
  assert.deepEqual(ga.options.filter(option => option.secret).map(option => option.value), ['', '']);
  const ig = sources.find(source => source.id === 'instagram');
  assert.equal(ig.account, '123456');
  assert.equal(ig.daily, true);
  assert.doesNotMatch(JSON.stringify(sources), /demo-ga-client-secret|demo-ga-refresh-token|demo-ig-access-token/);

  await assert.rejects(connections.change({ ...instagram, account: '987654', token: '' }), { code: 400 });
  await connections.change({ ...instagram, daily: false, token: '' });
  assert.equal(JSON.parse(await readFile(connections.file, 'utf8')).instagram.token, instagram.token);
  const disconnected = await connections.change({ provider: 'analytics', action: 'disconnect' });
  assert.equal(disconnected.find(source => source.id === 'analytics').saved, false);
  assert.equal(Object.hasOwn(JSON.parse(await readFile(connections.file, 'utf8')), 'analytics'), false);
});

test('GA4 OAuth yenilənir, Instagram yerli tokenlə oxunur və platforma göstəriciləri qarışmır', async t => {
  const calls = [];
  const connections = await connectionsFor(t, async (target, options) => {
    const url = new URL(target);
    calls.push({ url, options });
    switch (url.hostname) {
      case 'oauth2.googleapis.com': return Response.json({ access_token: 'demo-refreshed-ga', expires_in: 3600 });
      case 'analyticsdata.googleapis.com': return Response.json(gaReport);
      case 'graph.facebook.com': return Response.json(igReport);
      default: assert.fail('Gözlənilməyən KPI ünvanı');
    }
  });
  await connections.change(analytics);
  await connections.change(instagram);

  const ga = await connections.sync({ provider: 'analytics', ...period, scope: 'Yeni il' }, { linked: true });
  assert.equal(ga.metrics.visits, 120);
  assert.equal(ga.metrics.conversions, null);
  assert.equal(ga.metrics.attributedConversions, 7);
  assert.equal(ga.metrics.revenue, 435.90);
  assert.equal(ga.currency, 'AZN');
  assert.equal(calls[0].url.pathname, '/token');
  assert.equal(calls[0].options.method, 'POST');
  assert.deepEqual(Object.fromEntries(calls[0].options.body), {
    client_id: oauth.clientId, client_secret: oauth.clientSecret, refresh_token: oauth.refreshToken, grant_type: 'refresh_token',
  });
  assert.equal(calls[1].url.pathname, '/v1beta/properties/456001:runReport');
  assert.equal(calls[1].options.headers.authorization, 'Bearer demo-refreshed-ga');
  assert.equal(JSON.parse(calls[1].options.body).dimensionFilter.filter.stringFilter.value, 'Yeni il');
  await connections.sync({ provider: 'analytics', ...period });
  assert.equal(calls.filter(call => call.url.pathname === '/token').length, 1);

  const ig = await connections.sync({ provider: 'instagram', ...period });
  assert.equal(ig.metrics.reach, 210);
  assert.equal(ig.metrics.views, 470);
  assert.equal(ig.metrics.interactions, 33);
  assert.equal(ig.metrics.visits, null);
  assert.equal(ig.currency, null);
  const request = calls.at(-1);
  assert.equal(request.url.pathname, '/v27.0/123456/insights');
  assert.equal(request.options.headers.authorization, 'Bearer demo-ig-access-token');
  assert.equal(request.url.searchParams.get('metric_type'), 'total_value');
  assert.equal(+request.url.searchParams.get('since'), Date.parse(period.start + 'T00:00:00+04:00') / 1000);
  assert.equal(+request.url.searchParams.get('until'), Date.parse(period.end + 'T00:00:00+04:00') / 1000 + 86400);
  assert.ok(calls.every(call => call.options.redirect === 'error' && !/demo-/.test(call.url.href)));
  await assert.rejects(connections.sync({ provider: 'instagram', scope: '123', ...period }, { linked: true }), { code: 400 });
  assert.equal(calls.length, 4);
});

test('gündəlik KPI Bakı tarixi ilə hər mənbə və dövr üçün yalnız bir hesab hesabatı hazırlayır', async t => {
  let requested = 0;
  const fetchImpl = async () => { requested++; return Response.json(igReport); };
  const connections = await connectionsFor(t, fetchImpl);
  await connections.change(instagram);
  const shortlyAfterMidnight = Date.parse('2026-12-03T20:05:00Z');
  const actual = await Promise.all([connections.collectDue([], shortlyAfterMidnight), connections.collectDue([], shortlyAfterMidnight)]);
  assert.equal(requested, 1);
  const [report] = actual.flat();
  assert.equal(report.periodStart, period.start);
  assert.equal(report.periodEnd, period.end);
  assert.deepEqual(await connections.collectDue([], shortlyAfterMidnight + 1000), []);

  const restarted = createKpiConnections(connections.file, { env: {}, fetchImpl });
  assert.deepEqual(await restarted.collectDue([report], shortlyAfterMidnight), []);
  assert.equal(requested, 1);
  const later = await restarted.collectDue([report], shortlyAfterMidnight + 86400 * 1000);
  assert.equal(later[0].periodEnd, '2026-12-04');
  assert.equal(requested, 2);
});

test('gündəlik KPI müvəqqəti platforma xətasından sonra eyni Bakı günündə təkrar yoxlanır', async t => {
  t.mock.method(console, 'warn', () => {});
  let requested = 0;
  const connections = await connectionsFor(t, async () => {
    requested++;
    return requested === 1 ? new Response(null, { status: 503 }) : Response.json(igReport);
  });
  await connections.change(instagram);
  const now = Date.parse('2026-12-03T20:05:00Z');
  assert.deepEqual(await connections.collectDue([], now), []);
  assert.deepEqual(await connections.collectDue([], now + 10 * 60_000), []);
  assert.equal(requested, 1);
  assert.equal((await connections.collectDue([], now + 30 * 60_000))[0].metrics.reach, 210);
  assert.equal(requested, 2);
});
