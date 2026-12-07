// Ofisin hesabat MCP-si: agentə Google açarı vermir, yalnız 127.0.0.1-ə danışır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { toolList, loopbackUrl, handleRpc, callOffice, encodeMessage, createParser } from '../marketing-mcp.mjs';

function listen(handler) {
  const server = createServer(handler);
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, close: () => new Promise(r => server.close(r)) }));
  });
}

test('alət siyahısı yalnız işçinin hesabını və, yazma bağlıdırsa, təsdiq sorğusunu göstərir', () => {
  const names = toolList(['gsc'], false).map(tool => tool.name);
  assert.deepEqual(names, ['gsc_queries', 'gsc_pages']);
  assert.ok(toolList(['gsc'], true).some(tool => tool.name === 'gsc_submit_sitemap'));
  assert.equal(toolList(['ga4'], false).some(tool => tool.name.startsWith('ads_')), false);
});

test('ünvan yalnız yerli ofis ola bilər', () => {
  assert.equal(loopbackUrl('http://127.0.0.1:5180/api/connections/tool')?.hostname, '127.0.0.1');
  assert.equal(loopbackUrl('http://localhost:5180/api/connections/tool')?.hostname, 'localhost');
  assert.equal(loopbackUrl('https://127.0.0.1:5180/api/connections/tool'), null);
  assert.equal(loopbackUrl('http://evil.example/api/connections/tool'), null);
  assert.equal(loopbackUrl('not a url'), null);
});

test('JSON-RPC aləti çağırır və tanınmayanı rədd edir', async () => {
  const init = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize' }, { providers: ['gsc'], writes: false, call: async () => ({}) });
  assert.equal(init.result.serverInfo.name, 'ofis-hesabat');
  assert.equal(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, { providers: ['gsc'], writes: false, call: async () => ({}) }), null);
  const list = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { providers: ['ga4'], writes: false, call: async () => ({}) });
  assert.deepEqual(list.result.tools.map(tool => tool.name), ['ga4_report']);
  const called = [];
  const ok = await handleRpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'ga4_report', arguments: { start: '2026-11-01' } } }, {
    providers: ['ga4'], writes: false, call: async (name, args) => { called.push([name, args]); return { sessions: '4' }; },
  });
  assert.deepEqual(called, [['ga4_report', { start: '2026-11-01' }]]);
  assert.match(ok.result.content[0].text, /"sessions":"4"/);
  const blocked = await handleRpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'ads_set_budget', arguments: {} } }, {
    providers: ['ga4'], writes: false, call: async () => { throw new Error('çağırılmamalıdır'); },
  });
  assert.equal(blocked.result.isError, true);
  const failed = await handleRpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'ga4_report', arguments: {} } }, {
    providers: ['ga4'], writes: false, call: async () => { throw new Error('Ofis hesabat servisi cavab vermədi'); },
  });
  assert.match(failed.result.content[0].text, /cavab vermədi/);
});

test('ofisə gedən sorğu bearer daşıyır və kənar ünvana getmir', async () => {
  const office = await listen((req, res) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      const body = JSON.parse(raw);
      assert.equal(req.headers.authorization, 'Bearer ' + 'ab'.repeat(32));
      assert.equal(body.name, 'gsc_queries');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ rows: [{ key: 'telehome' }] }));
    });
  });
  try {
    const token = 'ab'.repeat(32);
    const data = await callOffice(`http://127.0.0.1:${office.port}/api/connections/tool`, token, 'gsc_queries', { limit: '5' });
    assert.equal(data.rows[0].key, 'telehome');
    await assert.rejects(() => callOffice('http://evil.example/tool', token, 'gsc_queries', {}), /yerli ofis/);
    await assert.rejects(() => callOffice(`http://127.0.0.1:${office.port}/api/connections/tool`, 'qisa', 'gsc_queries', {}), /yerli ofis/);
  } finally { await office.close(); }
});

test('cavab bir sətir JSON-dur, köhnə Content-Length də oxunur', () => {
  const encoded = encodeMessage({ jsonrpc: '2.0', id: 1, method: 'ping', result: { text: 'sətir\niçi' } });
  assert.equal(encoded.endsWith('\n'), true);
  assert.equal(encoded.includes('Content-Length'), false);
  assert.equal(encoded.slice(0, -1).includes('\n'), false);
  const got = [];
  const push = createParser(message => got.push(message));
  const raw = Buffer.from(encoded);
  push(raw.subarray(0, 8));
  assert.equal(got.length, 0);
  push(raw.subarray(8));
  assert.equal(got[0].method, 'ping');
  const json = JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' });
  const framed = Buffer.from(`Content-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}`);
  push(framed.subarray(0, 12));
  assert.equal(got.length, 1);
  push(framed.subarray(12));
  assert.equal(got[1].id, 2);
});
