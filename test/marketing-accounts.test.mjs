// Marketinq hesabları: Google API-ləri saxtalaşdırılır, şəbəkəyə çıxılmır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createVerify, generateKeyPairSync } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  createMarketingAccounts, decideOwner, explainGoogleError, defaultProviders, accessFor, rulesText,
  questionNeedsData, formatDoctor,
} from '../marketing-accounts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EMAIL = 'ofis@test-project.iam.gserviceaccount.com';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' });

const sha256 = value => createHash('sha256').update(value).digest('base64url');
const modeOf = async file => (await stat(file)).mode & 0o777;
const secretLeak = /BEGIN PRIVATE KEY|refreshToken|clientSecret|client_secret|private_key|ya29\.|1\/\/office-refresh|GOCSPX-testsecret|AIzaDevToken1|EAABtesttoken|tt-token-value/;

function reply(status, body) {
  const text = body == null ? '' : (typeof body === 'string' ? body : JSON.stringify(body));
  return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => (text ? JSON.parse(text) : {}) };
}

function serviceAccount() {
  return { type: 'service_account', client_email: EMAIL, private_key: PEM, project_id: 'test-project', private_key_id: 'should-not-be-stored' };
}

async function harness({ confirm = async () => true } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-hesab-'));
  const file = path.join(dir, 'marketing-accounts.json');
  const seen = [];
  let clock = Date.parse('2026-12-07T08:00:00Z');
  const routes = [];
  const fetchImpl = async (url, options = {}) => {
    const target = String(url);
    const body = options.body == null ? '' : String(options.body);
    const hit = { url: target, method: options.method || 'GET', body, headers: options.headers || {} };
    seen.push(hit);
    for (const route of routes) {
      const match = route.test(hit);
      if (match) return reply(route.status ?? 200, route.body(hit));
    }
    return reply(500, { error: { message: 'gözlənilməyən sorğu ' + target } });
  };
  const accounts = createMarketingAccounts(file, { fetchImpl, now: () => clock, confirm });
  return {
    dir, file, seen, accounts, routes,
    setClock(value) { clock = value; },
    async stop() { await rm(dir, { recursive: true, force: true }); },
  };
}

function googleOk(extra = []) {
  return [
    { test: hit => hit.url.startsWith('https://oauth2.googleapis.com/token'), body: () => ({ access_token: 'ya29.test-token', expires_in: 3600, token_type: 'Bearer' }) },
    { test: hit => hit.url.includes('/searchAnalytics/query'), body: () => ({ rows: [{ keys: ['telehome'], clicks: 3, impressions: 40, ctr: 0.07, position: 6.2 }] }) },
    { test: hit => hit.url.includes('analyticsdata.googleapis.com') && hit.url.includes(':runReport'), body: () => ({ metadata: { currencyCode: 'AZN' }, rows: [{ metricValues: [{ value: '10' }, { value: '8' }, { value: '1' }, { value: '20.5' }] }] }) },
    { test: hit => hit.url.endsWith('/webmasters/v3/sites'), body: () => ({ siteEntry: [{ siteUrl: 'sc-domain:telehome.az', permissionLevel: 'siteFullUser' }, { siteUrl: 'https://myshops.az/', permissionLevel: 'siteOwner' }] }) },
    { test: hit => hit.url.includes('accountSummaries'), body: () => ({ accountSummaries: [{ displayName: 'Samig', propertySummaries: [{ property: 'properties/123456789', displayName: 'Telehome' }] }] }) },
    ...extra,
  ];
}

test('boş ofis şəbəkəyə çıxmır və sirr yaratmır', async () => {
  const h = await harness();
  try {
    h.routes.push({ test: () => true, status: 500, body: () => ({ error: 'çağırılmamalıdır' }) });
    const report = await h.accounts.doctor();
    assert.equal(h.seen.length, 0);
    assert.deepEqual(report.items.map(item => item.status), ['not_configured', 'not_configured', 'not_configured', 'not_configured', 'not_configured']);
    assert.match(formatDoctor(report), /not configured/);
    assert.equal(report.items.some(item => item.status === 'error'), false);
    await assert.rejects(stat(h.file));
    const remote = await h.accounts.handle({ method: 'GET', pathname: '/api/connections', query: new URLSearchParams(), local: false });
    assert.equal(remote.status, 403);
    const view = await h.accounts.handle({ method: 'GET', pathname: '/api/connections', query: new URLSearchParams(), local: true, team: [{ id: 'seo', name: 'Nicat', role: 'SEO' }] });
    assert.equal(view.status, 200);
    assert.equal(view.body.items.find(item => item.id === 'gsc').status, 'not_configured');
    assert.deepEqual(view.body.access[0].providers, ['gsc']);
    assert.doesNotMatch(JSON.stringify(view.body), secretLeak);
    const bad = await h.accounts.handle({ method: 'POST', pathname: '/api/connections/google/start', local: true, body: {} });
    assert.equal(bad.status, 403);
    assert.match(bad.body.error, /ayarlar səhifəsindən/);
    const opened = await h.accounts.handle({ method: 'GET', pathname: '/api/connections', query: new URLSearchParams(), local: true, browser: true });
    assert.equal(opened.body.panel, undefined);
    const still = await h.accounts.handle({ method: 'POST', pathname: '/api/connections/google/start', local: true, browser: true, body: {} });
    assert.equal(still.status, 400);
    assert.match(still.body.error, /Client ID/);
    await assert.rejects(stat(h.file));
    const denied = await harness({ confirm: async () => false });
    try {
      const forged = await denied.accounts.handle({ method: 'POST', pathname: '/api/connections/settings', local: true, browser: true, body: { writes: true } });
      assert.equal(forged.status, 403);
      assert.match(forged.body.error, /təsdiq etmədi/);
      assert.equal((await denied.accounts.read()).writes, undefined);
    } finally { await denied.stop(); }
  } finally { await h.stop(); }
});

test('xəta mətnləri Samigin ilişəcəyi yerləri deyir və sirri silir', () => {
  assert.match(explainGoogleError(400, { error: 'redirect_uri_mismatch', error_description: 'mismatch' }), /Desktop app/);
  assert.match(explainGoogleError(0, { error: 'access_denied' }), /Test users/);
  assert.match(explainGoogleError(0, { error: 'access_denied' }), /Advanced/);
  assert.match(explainGoogleError(401, { error: 'invalid_client', error_description: 'bad' }), /Client ID/);
  assert.match(explainGoogleError(400, { error: 'invalid_grant' }), /bir də qoşun/);
  assert.match(explainGoogleError(403, { error: { message: 'The developer token is not approved' } }), /Basic access/);
  assert.match(explainGoogleError(403, { error: { message: 'Search Console API has not been used in project' } }), /API aktiv deyil/);
  const denied = explainGoogleError(403, { error: { status: 'PERMISSION_DENIED', message: 'forbidden' } }, { email: EMAIL });
  assert.match(denied, new RegExp(EMAIL));
  assert.match(denied, /İstifadəçilər|Viewer/);
  const scrubbed = explainGoogleError(401, { error: { message: 'bad ya29.abcDEF123 and -----BEGIN PRIVATE KEY-----\nSECRET\n-----END PRIVATE KEY-----' } });
  assert.doesNotMatch(scrubbed, /ya29\.|BEGIN PRIVATE|SECRET/);
});

test('rol üzrə icazə və dünya qaydası', () => {
  assert.deepEqual(defaultProviders({ id: 'seo' }), ['gsc']);
  assert.deepEqual(defaultProviders({ id: 'analyst' }), ['ga4']);
  assert.deepEqual(defaultProviders({ id: 'cmo' }), ['gsc', 'ga4', 'ads']);
  assert.deepEqual(defaultProviders({ id: 'account' }), ['ga4', 'ads']);
  assert.deepEqual(defaultProviders({ id: 'smm' }), []);
  assert.deepEqual(defaultProviders({ id: 'x', role: 'SEO mütəxəssisi' }), ['gsc']);
  assert.ok(defaultProviders({ id: 'y', role: 'Meta ads mütəxəssisi' }).includes('meta'));
  assert.deepEqual(accessFor({ id: 'seo' }, { seo: [] }), []);
  assert.equal(rulesText([]), '');
  assert.match(rulesText(['gsc']), /yalnız oxumaq/);
  assert.match(rulesText(['gsc']), /təsdiqi/);
  assert.equal(questionNeedsData('salam', ['gsc', 'ga4', 'ads']), false);
  assert.equal(questionNeedsData('telehome axtarış sorğuları', ['gsc']), true);
});

test('servis hesabı Search Console və GA4 oxuyur, açar brauzerə və MCP faylına düşmür', async () => {
  const h = await harness();
  try {
    h.routes.push(...googleOk([
      { test: hit => hit.method === 'PUT' && hit.url.includes('/sitemaps/'), body: () => '' },
    ]));
    await assert.rejects(async () => h.accounts.saveServiceAccount({ type: 'user' }), /oxunmadı/);
    const view = await h.accounts.saveServiceAccount(serviceAccount());
    assert.equal(await modeOf(h.file), 0o600);
    assert.equal(view.google.method, 'service-account');
    assert.equal(view.google.email, EMAIL);
    assert.doesNotMatch(JSON.stringify(view), secretLeak);
    const stored = JSON.parse(await readFile(h.file, 'utf8'));
    assert.match(stored.google.serviceAccount.private_key, /BEGIN PRIVATE KEY/);
    assert.equal(stored.google.serviceAccount.private_key_id, undefined);
    const unpicked = await h.accounts.doctor();
    assert.equal(h.seen.length, 0);
    assert.equal(unpicked.items.find(item => item.id === 'gsc').status, 'not_configured');
    assert.match(unpicked.items.find(item => item.id === 'gsc').reason, /seçilməyib/);

    const listed = await h.accounts.discover();
    assert.ok(listed.gsc.some(site => site.siteUrl === 'sc-domain:telehome.az'));
    assert.ok(listed.ga4.some(row => row.propertyId === '123456789'));
    assert.match(listed.errors.ads, /OAuth|developer token/);
    const assertion = h.seen.filter(hit => hit.body.includes('jwt-bearer')).map(hit => new URLSearchParams(hit.body).get('assertion'));
    assert.ok(assertion.length >= 1);
    for (const token of assertion) {
      const [header, payload, signature] = token.split('.');
      const verify = createVerify('RSA-SHA256');
      verify.update(`${header}.${payload}`);
      verify.end();
      assert.equal(verify.verify(publicKey, Buffer.from(signature, 'base64url')), true);
      const claim = JSON.parse(Buffer.from(payload, 'base64url').toString());
      assert.equal(claim.iss, EMAIL);
      assert.equal(claim.aud, 'https://oauth2.googleapis.com/token');
      assert.doesNotMatch(token, /BEGIN PRIVATE KEY/);
    }
    assert.doesNotMatch(JSON.stringify(h.seen), /BEGIN PRIVATE KEY/);

    await assert.rejects(async () => h.accounts.select({ gsc: ['javascript:alert(1)'] }), /Search Console saytı/);
    await h.accounts.select({
      gsc: ['sc-domain:telehome.az', 'https://myshops.az/'],
      ga4: [{ propertyId: '123456789', label: 'Telehome' }],
      ads: [],
    });
    h.seen.length = 0;
    const report = await h.accounts.doctor();
    assert.equal(report.items.find(item => item.id === 'gsc').status, 'ok');
    assert.equal(report.items.find(item => item.id === 'ga4').status, 'ok');
    assert.equal(report.items.find(item => item.id === 'ads').status, 'not_configured');
    const query = h.seen.find(hit => hit.url.includes('searchAnalytics/query'));
    assert.equal(JSON.parse(query.body).startDate !== undefined, true);
    assert.equal(JSON.parse(query.body).start, undefined);

    const rows = await h.accounts.tool({ id: 'seo' }, 'gsc_queries', { start: '2026-11-01', end: '2026-11-07' });
    assert.equal(rows.rows[0].key, 'telehome');
    assert.equal(rows.rows[0].clicks, 3);
    const pages = await h.accounts.tool({ id: 'seo' }, 'gsc_pages', {});
    assert.equal(pages.rows[0].impressions, 40);
    await assert.rejects(() => h.accounts.tool({ id: 'copy' }, 'gsc_queries', {}), /icazəsi yoxdur/);
    await h.accounts.saveSettings({ access: { seo: [] } });
    await assert.rejects(() => h.accounts.tool({ id: 'seo' }, 'gsc_queries', {}), /icazəsi yoxdur/);
    await h.accounts.saveSettings({ access: { seo: null } });
    const ga = await h.accounts.tool({ id: 'analyst' }, 'ga4_report', {});
    assert.equal(ga.sessions, '10');
    assert.equal(ga.currency, 'AZN');
    await assert.rejects(() => h.accounts.tool({ id: 'seo' }, 'ga4_report', {}), /icazəsi yoxdur/);

    const before = h.seen.length;
    await assert.rejects(() => h.accounts.tool({ id: 'seo' }, 'gsc_submit_sitemap', { siteUrl: 'sc-domain:telehome.az', sitemapUrl: 'https://telehome.az/sitemap.xml' }), /Yazma bağlıdır/);
    assert.equal(h.seen.length, before);
    await h.accounts.saveSettings({ writes: true });
    const pending = await h.accounts.tool({ id: 'seo' }, 'gsc_submit_sitemap', { siteUrl: 'sc-domain:telehome.az', sitemapUrl: 'https://telehome.az/sitemap.xml' });
    assert.equal(pending.approval, 'pending');
    assert.equal(h.seen.some(hit => hit.url.includes('/sitemaps/')), false);
    const approved = await h.accounts.approve(pending.id);
    assert.equal(approved.ok, true);
    assert.equal(h.seen.some(hit => hit.method === 'PUT' && hit.url.includes('/sitemaps/')), true);
    await assert.rejects(() => h.accounts.approve(pending.id), /tapılmadı/);

    const again = await h.accounts.tool({ id: 'seo' }, 'gsc_submit_sitemap', { siteUrl: 'sc-domain:telehome.az', sitemapUrl: 'https://telehome.az/sitemap.xml' });
    h.routes.length = 0;
    h.routes.push({ test: hit => hit.url.includes('/sitemaps/'), status: 403, body: () => ({ error: { status: 'PERMISSION_DENIED', message: 'forbidden' } }) });
    h.routes.push(...googleOk());
    await assert.rejects(() => h.accounts.approve(again.id), /icazəsi yoxdur|İstifadəçilər/);
    const restored = await h.accounts.view();
    assert.equal(restored.pending.some(row => row.id === again.id), true);
    assert.doesNotMatch(JSON.stringify(restored), secretLeak);

    h.seen.length = 0;
    const text = await h.accounts.brief({ id: 'seo' });
    assert.match(text, /telehome/);
    const calls = h.seen.length;
    assert.equal(await h.accounts.brief({ id: 'seo' }), text);
    assert.equal(h.seen.length, calls);

    const mcp = await h.accounts.writeMcpConfig(h.dir, {
      url: 'http://127.0.0.1:5180/api/connections/tool', agent: { id: 'seo' }, nodePath: process.execPath, scriptPath: path.join(ROOT, 'marketing-mcp.mjs'),
    });
    assert.equal(await modeOf(mcp.file), 0o600);
    const cfg = JSON.parse(await readFile(mcp.file, 'utf8'));
    assert.equal(cfg.mcpServers['ofis-hesabat'].env.OFIS_PROVIDERS, 'gsc');
    assert.match(cfg.mcpServers['ofis-hesabat'].env.OFIS_TOKEN, /^[a-f0-9]{64}$/);
    assert.doesNotMatch(JSON.stringify(cfg), secretLeak);
    await assert.rejects(() => h.accounts.writeMcpConfig(h.dir, { url: 'http://evil.example/tool', agent: { id: 'seo' }, nodePath: 'node', scriptPath: 'x' }), /yerli ofis/);
    assert.equal(await h.accounts.writeMcpConfig(h.dir, { url: 'http://127.0.0.1:9/api/connections/tool', agent: { id: 'copy' }, nodePath: 'node', scriptPath: 'x' }), null);
    const tool = await h.accounts.handle({
      method: 'POST', pathname: '/api/connections/tool', local: true,
      authorization: 'Bearer ' + cfg.mcpServers['ofis-hesabat'].env.OFIS_TOKEN,
      body: { name: 'gsc_queries', arguments: { start: '2026-11-01', end: '2026-11-02' } },
    });
    assert.equal(tool.status, 200);
    assert.equal(tool.body.rows[0].key, 'telehome');
    const denied = await h.accounts.handle({ method: 'POST', pathname: '/api/connections/tool', local: true, authorization: 'Bearer nope', body: { name: 'gsc_queries' } });
    assert.equal(denied.status, 401);
  } finally { await h.stop(); }
});

test('boş Search Console cavabı da ok sayılır, 403 səbəbi e-poçtu göstərir', async () => {
  const h = await harness();
  try {
    h.routes.push(
      { test: hit => hit.url.startsWith('https://oauth2.googleapis.com/token'), body: () => ({ access_token: 'ya29.test-token', expires_in: 3600 }) },
      { test: hit => hit.url.includes('searchAnalytics'), status: 403, body: () => ({ error: { status: 'PERMISSION_DENIED', message: 'User does not have sufficient permission' } }) },
    );
    await h.accounts.saveServiceAccount(serviceAccount());
    await h.accounts.select({ gsc: ['sc-domain:telehome.az'], ga4: [], ads: [] });
    const report = await h.accounts.doctor();
    const gsc = report.items.find(item => item.id === 'gsc');
    assert.equal(gsc.status, 'error');
    assert.match(gsc.reason, new RegExp(EMAIL));
    h.routes.length = 0;
    h.routes.push(
      { test: hit => hit.url.startsWith('https://oauth2.googleapis.com/token'), body: () => ({ access_token: 'ya29.test-token', expires_in: 3600 }) },
      { test: hit => hit.url.includes('searchAnalytics'), body: () => ({ rows: [] }) },
    );
    h.accounts && h.setClock(h && Date.parse('2026-12-08T08:00:00Z'));
    const again = await h.accounts.doctor();
    assert.equal(again.items.find(item => item.id === 'gsc').status, 'ok');
  } finally { await h.stop(); }
});

test('canlı yoxlama başqa saytın GET sorğusu ilə açılmır', async () => {
  const h = await harness();
  try {
    h.routes.push(
      { test: hit => hit.url.startsWith('https://oauth2.googleapis.com/token'), body: () => ({ access_token: 'ya29.test-token', expires_in: 3600 }) },
      { test: hit => hit.url.includes('searchAnalytics'), body: () => ({ rows: [] }) },
    );
    await h.accounts.saveServiceAccount(serviceAccount());
    await h.accounts.select({ gsc: ['sc-domain:telehome.az'], ga4: [], ads: [] });
    h.seen.length = 0;
    const blocked = await h.accounts.handle({
      method: 'GET', pathname: '/api/connections', query: new URLSearchParams('probe=1'), local: true,
    });
    assert.equal(blocked.status, 403);
    assert.match(blocked.body.error, /ayarlar səhifəsindən/);
    assert.equal(h.seen.length, 0);
    const allowed = await h.accounts.handle({
      method: 'GET', pathname: '/api/connections', query: new URLSearchParams('probe=1'),
      local: true, browser: true,
    });
    assert.equal(allowed.body.panel, undefined);
    assert.equal(allowed.status, 200);
    assert.equal(allowed.body.items.find(item => item.id === 'gsc').status, 'ok');
    assert.ok(h.seen.some(hit => hit.url.includes('searchAnalytics')));
  } finally { await h.stop(); }
});

test('seçim yalnız gələn siyahını əvəz edir və köhnə yoxlamanı silir', async () => {
  const h = await harness();
  try {
    h.routes.push(
      { test: hit => hit.url.startsWith('https://oauth2.googleapis.com/token'), body: () => ({ access_token: 'ya29.test-token', expires_in: 3600 }) },
      { test: hit => hit.url.includes('searchAnalytics'), status: 403, body: () => ({ error: { status: 'PERMISSION_DENIED', message: 'User does not have sufficient permission' } }) },
    );
    await h.accounts.saveServiceAccount(serviceAccount());
    await h.accounts.select({
      gsc: ['sc-domain:telehome.az'],
      ga4: [{ propertyId: '123', label: 'Telehome' }],
      ads: [{ customerId: '1234567890', label: 'Ads' }],
    });
    const probed = await h.accounts.doctor();
    assert.equal(probed.items.find(item => item.id === 'gsc').status, 'error');
    await h.accounts.select({ gsc: ['https://myshops.az/'] });
    const stored = JSON.parse(await readFile(h.file, 'utf8'));
    assert.deepEqual(stored.gsc, ['https://myshops.az/']);
    assert.equal(stored.ga4[0].propertyId, '123');
    assert.equal(stored.ads.customers[0].customerId, '1234567890');
    const view = await h.accounts.view();
    const gsc = view.items.find(item => item.id === 'gsc');
    assert.equal(gsc.status, 'not_configured');
    assert.match(gsc.reason, /Yoxla/);
    assert.equal(view.checkedAt, null);
  } finally { await h.stop(); }
});

test('OAuth reklamı, Meta və TikTok yalnız oxunur; təsdiqdən əvvəl büdcə dəyişmir', async () => {
  const h = await harness();
  try {
    h.routes.push(
      { test: hit => hit.url === 'https://oauth2.googleapis.com/token' && hit.body.includes('authorization_code'), body: () => ({ access_token: 'ya29.test-token', refresh_token: '1//office-refresh', expires_in: 3600, scope: 'https://www.googleapis.com/auth/adwords https://www.googleapis.com/auth/webmasters.readonly' }) },
      { test: hit => hit.url.includes('/userinfo'), body: () => ({ email: 'samig@gmail.com' }) },
      { test: hit => hit.url.startsWith('https://oauth2.googleapis.com/token'), body: () => ({ access_token: 'ya29.test-token', expires_in: 3600 }) },
      { test: hit => hit.url.includes('listAccessibleCustomers'), body: () => ({ resourceNames: ['customers/1234567890'] }) },
      { test: hit => hit.url.includes('googleAds:search') && hit.body.includes('descriptive_name'), body: () => ({ results: [{ customer: { descriptiveName: 'Telehome Ads' } }] }) },
      { test: hit => hit.url.includes('googleAds:search'), body: hit => {
        assert.equal(hit.headers['developer-token'], 'AIzaDevToken1');
        assert.equal(hit.headers['login-customer-id'], '9999999999');
        assert.match(hit.url, /\/v26\/customers\/1234567890\//);
        if (hit.body.includes('campaign_budget')) return { results: [{ campaign: { id: '55' }, campaignBudget: { resourceName: 'customers/1234567890/campaignBudgets/77' } }] };
        return { results: [{ campaign: { id: '55', name: 'Yay', status: 'ENABLED' }, metrics: { impressions: '100', clicks: '4', cost_micros: '2500000', conversions: 1 }, customer: { currency_code: 'AZN' } }] };
      } },
      { test: hit => hit.url.includes(':mutate'), body: () => ({ results: [{}] }) },
      { test: hit => hit.url.includes('graph.facebook.com'), body: hit => {
        assert.match(hit.url, /\/v27\.0\/act_12345/);
        assert.equal(hit.headers.authorization, 'Bearer EAABtesttoken');
        return hit.url.includes('insights') ? { data: [{ campaign_name: 'Yay', impressions: '9', clicks: '1', spend: '2.5' }] } : { name: 'Telehome' };
      } },
      { test: hit => hit.url.includes('business-api.tiktok.com'), body: hit => {
        assert.match(hit.url, /\/open_api\/v1\.3\//);
        assert.equal(hit.headers['access-token'], 'tt-token-value');
        return { code: 0, message: 'OK', data: { list: [{ metrics: { campaign_name: 'TT' }, dimensions: { campaign_id: '1' } }] } };
      } },
    );
    const started = await h.accounts.beginOAuth({
      clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-testsecret', services: ['ads'],
      redirectUri: 'http://127.0.0.1:5180/api/connections/oauth/callback',
    });
    const auth = new URL(started.url);
    assert.equal(auth.origin, 'https://accounts.google.com');
    assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(auth.searchParams.has('client_secret'), false);
    assert.match(auth.searchParams.get('scope'), /adwords/);
    assert.match(auth.searchParams.get('scope'), /userinfo\.email/);
    assert.doesNotMatch(auth.searchParams.get('scope'), /webmasters/);
    const callback = await h.accounts.handle({
      method: 'GET', pathname: '/api/connections/oauth/callback', local: true,
      query: new URLSearchParams({ code: '4/0A-office-code', state: auth.searchParams.get('state') }),
    });
    assert.equal(callback.status, 302);
    assert.equal(callback.redirect, '/setup.html?hesab=ok');
    const tokenCall = h.seen.find(hit => hit.body.includes('authorization_code'));
    const verifier = new URLSearchParams(tokenCall.body).get('code_verifier');
    assert.equal(sha256(verifier), auth.searchParams.get('code_challenge'));
    const after = await h.accounts.view();
    assert.equal(after.google.email, 'samig@gmail.com');
    assert.equal(after.google.adsReady, true);
    assert.doesNotMatch(JSON.stringify(after), secretLeak);
    assert.match(JSON.parse(await readFile(h.file, 'utf8')).google.refreshToken, /1\/\/office-refresh/);

    const denied = await h.accounts.handle({
      method: 'GET', pathname: '/api/connections/oauth/callback', local: true,
      query: new URLSearchParams({ error: 'access_denied', state: 'yox' }),
    });
    assert.equal(denied.status, 302);
    assert.match(decodeURIComponent(denied.redirect), /Test users/);

    await h.accounts.saveAdsToken('AIzaDevToken1');
    const found = await h.accounts.discover();
    assert.equal(found.ads[0].label, 'Telehome Ads');
    await h.accounts.select({ gsc: [], ga4: [], ads: [{ customerId: '123-456-7890', loginCustomerId: '999-999-9999', label: 'Telehome Ads' }] });
    const campaigns = await h.accounts.tool({ id: 'account' }, 'ads_campaigns', { start: '2026-11-01', end: '2026-11-07' });
    assert.equal(campaigns.rows[0].name, 'Yay');
    assert.equal(campaigns.rows[0].cost, 2.5);
    assert.equal(campaigns.rows[0].currency, 'AZN');
    await assert.rejects(() => h.accounts.tool({ id: 'analyst' }, 'ads_campaigns', {}), /icazəsi yoxdur/);
    const mutateBefore = h.seen.filter(hit => hit.url.includes(':mutate')).length;
    await assert.rejects(() => h.accounts.tool({ id: 'account' }, 'ads_set_budget', { customerId: '1234567890', campaignId: '55', amount: 40 }), /Yazma bağlıdır/);
    assert.equal(h.seen.filter(hit => hit.url.includes(':mutate')).length, mutateBefore);
    await h.accounts.saveSettings({ writes: true });
    const pause = await h.accounts.tool({ id: 'account' }, 'ads_set_status', { customerId: '1234567890', campaignId: '55', status: 'PAUSED' });
    assert.equal(h.seen.filter(hit => hit.url.includes(':mutate')).length, mutateBefore);
    await h.accounts.approve(pause.id);
    assert.equal(h.seen.filter(hit => hit.url.includes('campaigns:mutate')).length, 1);
    const budget = await h.accounts.tool({ id: 'cmo' }, 'ads_set_budget', { customerId: '1234567890', campaignId: '55', amount: 40 });
    await h.accounts.approve(budget.id);
    assert.equal(h.seen.filter(hit => hit.url.includes('campaignBudgets:mutate')).length, 1);

    await h.accounts.saveMeta({ accessToken: 'EAABtesttoken', adAccountId: 'act_12345' });
    await h.accounts.saveTikTok({ accessToken: 'tt-token-value', advertiserId: '778899' });
    const meta = await h.accounts.tool({ id: 'buyer', role: 'Meta ads' }, 'meta_campaigns', { start: '2026-11-01', end: '2026-11-07' });
    assert.equal(meta.rows[0].campaign_name, 'Yay');
    const tiktok = await h.accounts.tool({ id: 'buyer', role: 'Meta ads' }, 'tiktok_campaigns', { start: '2026-11-01', end: '2026-11-07' });
    assert.equal(tiktok.rows[0].metrics.campaign_name, 'TT');
    const checked = await h.accounts.doctor();
    assert.equal(checked.items.find(item => item.id === 'meta').status, 'ok');
    assert.equal(checked.items.find(item => item.id === 'tiktok').status, 'ok');
    assert.equal(checked.items.find(item => item.id === 'ads').status, 'ok');
    const pub = await h.accounts.view();
    assert.doesNotMatch(JSON.stringify(pub), secretLeak);
    assert.equal(pub.meta.connected, true);
    assert.equal(pub.ads.developerToken, true);
  } finally { await h.stop(); }
});

test('yazma açıqdırsa Search Console girişi yazma icazəsini də istəyir', async () => {
  const h = await harness();
  const oauth = {
    clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-testsecret', services: ['gsc'],
    redirectUri: 'http://127.0.0.1:5180/api/connections/oauth/callback',
  };
  const scopesOf = url => new URL(url).searchParams.get('scope').split(' ');
  try {
    const quiet = await h.accounts.beginOAuth(oauth);
    const quietScopes = scopesOf(quiet.url);
    assert.equal(quietScopes.includes('https://www.googleapis.com/auth/webmasters'), false);
    assert.ok(quietScopes.includes('https://www.googleapis.com/auth/webmasters.readonly'));
    await h.accounts.saveSettings({ writes: true });
    const loud = await h.accounts.beginOAuth(oauth);
    const loudScopes = scopesOf(loud.url);
    assert.ok(loudScopes.includes('https://www.googleapis.com/auth/webmasters'));
    assert.ok(loudScopes.includes('https://www.googleapis.com/auth/webmasters.readonly'));
  } finally { await h.stop(); }
});

test('əməliyyat cavabı heyəti saxlayır, alət rolu nişandan tanınır', async () => {
  const h = await harness();
  try {
    h.routes.push({ test: hit => hit.url.includes('graph.facebook.com'), body: () => ({ data: [{ campaign_name: 'Yay' }] }) });
    const team = [{ id: 'buyer', name: 'Aysel', role: 'Meta ads', skills: [] }, { id: 'seo', name: 'Nicat', role: 'SEO' }];
    const selected = await h.accounts.handle({
      method: 'POST', pathname: '/api/connections/select', local: true, browser: true, team,
      body: { gsc: ['sc-domain:telehome.az'], ga4: [], ads: [] },
    });
    assert.equal(selected.body.access.find(row => row.id === 'buyer').providers.includes('meta'), true);
    await h.accounts.saveMeta({ accessToken: 'EAABtesttoken', adAccountId: '12345' });
    const again = await h.accounts.view();
    assert.equal(again.access.find(row => row.id === 'seo').providers.includes('gsc'), true);
    const token = h.accounts.issueToken('buyer');
    const tool = await h.accounts.handle({
      method: 'POST', pathname: '/api/connections/tool', local: true,
      authorization: 'Bearer ' + token,
      body: { name: 'meta_campaigns', arguments: { start: '2026-11-01', end: '2026-11-07' } },
    });
    assert.equal(tool.status, 200, JSON.stringify(tool.body));
    assert.equal(tool.body.rows[0].campaign_name, 'Yay');
  } finally { await h.stop(); }
});

function fakeSpawn({ code = 0, out = '', error = false, exitFirst = false, closeBeforeError = false } = {}) {
  return () => {
    const handlers = {};
    const child = {
      stdout: { on(event, fn) { if (event === 'data') handlers.data = fn; } },
      on(event, fn) { handlers[event] = fn; },
      kill() {},
    };
    queueMicrotask(() => {
      if (closeBeforeError) {
        handlers.close?.(code);
        handlers.error?.(new Error('yoxdur'));
        return;
      }
      if (error) { handlers.error?.(new Error('yoxdur')); return; }
      if (exitFirst) handlers.exit?.(code);
      if (out) handlers.data?.(out);
      handlers.close?.(code);
    });
    return child;
  };
}

test('ekran təsdiqi başlıqla açılmır: ləğv, vaxt və əskik pəncərə yazmanı buraxmır', async () => {
  const lock = { held: false };
  assert.equal(await decideOwner('/api/connections/approve', {
    platform: 'darwin', tty: false, lock, spawnImpl: fakeSpawn({ out: 'button returned:İcazə ver, gave up:false' }),
  }), true);
  assert.equal(await decideOwner('/api/connections/approve', {
    platform: 'darwin', tty: false, lock, spawnImpl: fakeSpawn({ out: 'button returned:, gave up:true' }),
  }), false);
  assert.equal(await decideOwner('/api/connections/settings', {
    platform: 'linux', tty: false, lock, spawnImpl: fakeSpawn({ code: 1 }),
  }), false);
  assert.equal(await decideOwner('/api/connections/settings', {
    platform: 'linux', tty: false, lock, spawnImpl: fakeSpawn({ error: true }),
  }), false);
  lock.held = true;
  assert.equal(await decideOwner('/api/connections/approve', {
    platform: 'linux', tty: false, lock, spawnImpl: fakeSpawn({ code: 0 }),
  }), false);
  assert.equal(await decideOwner('/api/connections/approve', {
    platform: 'darwin', tty: true, lock: { held: false },
    spawnImpl: fakeSpawn({ out: 'button returned:İcazə ver, gave up:false', exitFirst: true }),
  }), true);
  assert.equal(await decideOwner('/api/connections/approve', {
    platform: 'darwin', tty: true, lock: { held: false }, spawnImpl: fakeSpawn({ code: null }),
  }), false);
  let prompted = false;
  assert.equal(await decideOwner('/api/connections/settings', {
    platform: 'linux', tty: true, lock: { held: false },
    spawnImpl: fakeSpawn({ code: -2, closeBeforeError: true }),
    answer: async () => { prompted = true; return true; },
  }), true);
  assert.equal(prompted, true);
  prompted = false;
  assert.equal(await decideOwner('/api/connections/settings', {
    platform: 'linux', tty: true, lock: { held: false },
    spawnImpl: fakeSpawn({ code: 1 }),
    answer: async () => { prompted = true; return true; },
  }), false);
  assert.equal(prompted, false);
  const seen = [];
  const capture = platform => (cmd, args) => { seen.push([platform, cmd, args]); return fakeSpawn({ code: 1 })(); };
  await decideOwner('/api/connections/settings', { platform: 'win32', tty: false, lock: { held: false }, spawnImpl: capture('win32') });
  await decideOwner('/api/connections/settings', { platform: 'linux', tty: false, lock: { held: false }, spawnImpl: capture('linux') });
  assert.match(seen.find(row => row[0] === 'win32')[2].at(-1), /MessageBoxDefaultButton\]::Button2/);
  assert.ok(seen.find(row => row[0] === 'linux')[2].includes('--default-cancel'));
  const previous = process.env.OFIS_OWNER_CONFIRM;
  process.env.OFIS_OWNER_CONFIRM = 'deny';
  try {
    let opened = false;
    assert.equal(await decideOwner('/api/connections/approve', {
      platform: 'darwin', tty: false, lock: { held: false }, spawnImpl: () => { opened = true; return fakeSpawn({ code: 0 })(); },
    }), false);
    assert.equal(opened, false);
  } finally {
    if (previous === undefined) delete process.env.OFIS_OWNER_CONFIRM;
    else process.env.OFIS_OWNER_CONFIRM = previous;
  }
});

test('cli: hesab yoxdursa not configured yazır və 0 ilə çıxır', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-cli-'));
  try {
    const child = spawn(process.execPath, [path.join(ROOT, 'marketing-accounts.mjs')], { env: { ...process.env, OUT_DIR: dir }, cwd: ROOT });
    let out = '';
    child.stdout.on('data', chunk => { out += chunk; });
    const code = await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', resolve);
    });
    assert.equal(code, 0);
    assert.match(out, /Google Search Console: not configured/);
    assert.match(out, /TikTok Ads: not configured/);
    await assert.rejects(stat(path.join(dir, 'marketing-accounts.json')));
  } finally { await rm(dir, { recursive: true, force: true }); }
});
