import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { createMessaging } from '../messaging.mjs';

const AGENTS = [
  { id: 'cmo', name: 'Elvin', role: 'Direktor' },
  { id: 'copy', name: 'Cavid', role: 'Kopirayter' },
];
const TELEGRAM = '123456789:abcdefghijklmnopqrstuvwxyzABCD';
const WHATSAPP = {
  provider: 'whatsapp', enabled: true, token: 'EXAMPLE_PRIVATE_ACCESS_123',
  ownerNumber: '+994 (50) 123-45-67', phoneNumberId: '1234567890',
  appSecret: 'example_app_secret_fixture', verifyToken: 'example-verify-token-2026', agentId: 'cmo',
};
const DAY = 24 * 60 * 60_000;
const FIXED_TIME = Date.UTC(2026, 11, 4, 10);
const ok = value => Response.json(value);

async function until(check) {
  const limit = Date.now() + 5000;
  while (!await check()) {
    if (Date.now() > limit) throw new Error('Gözlənilən mesaj cavabı gəlmədi.');
    await delay(20);
  }
}

async function fixture(t, overrides = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'marketinq-messaging-'));
  const file = join(dir, 'channels.json'), sent = [], replied = [];
  let clock = FIXED_TIME;
  const options = {
    file, now: () => clock, mode: () => 'live', agents: () => AGENTS,
    reply: input => { replied.push(input); return 'Agentin fərdi cavabı'; },
    fetcher: (url, init) => {
      sent.push([url, init]);
      return ok(init.method === 'GET' ? { id: WHATSAPP.phoneNumberId } : { messages: [{ id: 'wamid.EXAMPLE123=' }] });
    },
    ...overrides,
  };
  const channels = createMessaging(options);
  t.after(async () => { await channels.stop(); await rm(dir, { recursive: true, force: true }); });
  await channels.init();
  channels.start();
  return { channels, options, file, sent, replied, shift: ms => { clock += ms; } };
}

function meta({ from = '994501234567', id = 'wamid.FIXTURE123=', at = FIXED_TIME, phone = WHATSAPP.phoneNumberId, body = 'Mətn yaz', fromUserId } = {}) {
  const value = {
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: {
      metadata: { phone_number_id: phone },
      messages: [{ from, from_user_id: fromUserId, id, timestamp: String(at / 1000), type: 'text', text: { body } }],
    } }] }],
  };
  const raw = Buffer.from(JSON.stringify(value));
  const signature = 'sha256=' + createHmac('sha256', WHATSAPP.appSecret).update(raw).digest('hex');
  return [signature, raw];
}

test('WhatsApp yalnız imzalı və icazəli nömrədən mesajı qəbul edir, təkrarı bir daha göndərmir', async t => {
  const { channels, file, sent, replied } = await fixture(t);
  const configured = await channels.configure(WHATSAPP);
  assert.equal(configured.channels.whatsapp.configured, true);
  assert.equal(configured.channels.whatsapp.ownerNumber, '994501234567');
  for (const key of ['token', 'appSecret', 'verifyToken']) assert.ok(!JSON.stringify(configured).includes(WHATSAPP[key]));
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.match(await readFile(file, 'utf8'), /EXAMPLE_PRIVATE_ACCESS_123/);
  await assert.rejects(channels.send({ provider: 'whatsapp', text: 'Səhər qeydim' }), /24 saat/);
  const params = new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.verify_token': WHATSAPP.verifyToken, 'hub.challenge': '4288161' });
  assert.equal(await channels.webhookVerify(params), '4288161');
  params.set('hub.verify_token', 'incorrect');
  await assert.rejects(channels.webhookVerify(params), { code: 403 });

  await assert.rejects(channels.webhookEvent('sha256=' + 'a'.repeat(64), meta()[1]), { code: 403 });
  await channels.webhookEvent(...meta({ from: '994509999999' }));
  await channels.webhookEvent(...meta({ phone: '093233232' }));
  assert.equal(replied.length, 0);
  const message = meta({ body: 'Gizli dəyər ' + WHATSAPP.token });
  await Promise.all([channels.webhookEvent(...message), channels.webhookEvent(...message)]);
  await until(() => channels.view().channels.whatsapp.lastDelivery?.status === 'done');
  assert.equal(replied.length, 1);
  assert.equal(replied[0].agent.id, 'cmo');
  assert.equal(replied[0].text, 'Gizli dəyər •••');
  assert.equal(sent.length, 1);
  const [url, req] = sent[0];
  assert.equal(url, 'https://graph.facebook.com/v25.0/1234567890/messages');
  assert.equal(req.headers.authorization, 'Bearer ' + WHATSAPP.token);
  assert.equal(JSON.parse(req.body).text.body, 'Elvin: Agentin fərdi cavabı');
  assert.equal(JSON.parse(req.body).to, '994501234567');
  assert.ok(channels.view().channels.whatsapp.windowOpen);
});

test('WhatsApp pəncərəsi mesajın ilkin vaxtına əsaslanır və təkrar başladıqda qorunur', async t => {
  const { channels, options, sent, replied, shift } = await fixture(t);
  await channels.configure(WHATSAPP);
  await channels.webhookEvent(...meta({ at: FIXED_TIME - DAY + 30_000 }));
  await until(() => channels.view().channels.whatsapp.lastDelivery?.status === 'done');
  assert.equal(sent.length, 1);
  await channels.stop();
  shift(30_001);
  const reopened = createMessaging(options);
  t.after(() => reopened.stop());
  await reopened.init();
  reopened.start();
  assert.equal(reopened.view().channels.whatsapp.windowOpen, false);
  await assert.rejects(reopened.send({ provider: 'whatsapp', text: 'Xülasə' }), /24 saat/);
  await reopened.webhookEvent(...meta({ at: FIXED_TIME + 20_000, id: 'wamid.NEW=' }));
  await until(() => sent.length === 2);
  await reopened.send({ provider: 'whatsapp', agentId: 'copy', text: 'Mənə yeni mətn xülasəsi göndər' });
  await until(() => sent.length === 3);
  assert.equal(replied.at(-1).source, 'requested');
  assert.equal(replied.at(-1).agent.id, 'copy');
});

test('Telegram xüsusi yazışmanı cütləşdirir, qrup və üçüncü şəxsi keçib seçilən agentlə danışır', async t => {
  const incoming = [], requests = [], replied = [];
  const ownerId = 22345678;
  let nextId = 400;
  const update = (text, from = ownerId, type = 'private') => ({
    update_id: nextId++,
    message: { text, from: { id: from, is_bot: false }, chat: { type, id: from }, date: FIXED_TIME / 1000 },
  });
  const { channels } = await fixture(t, {
    reply: input => { replied.push(input); return 'Salam!'; },
    fetcher(url, options) {
      assert.ok(url.startsWith('https://api.telegram.org/bot' + TELEGRAM + '/'));
      const body = JSON.parse(options.body);
      requests.push({ path: url.split('/').at(-1), body });
      if (url.endsWith('/getMe')) return ok({ ok: true, result: { username: 'office_fixture_bot', is_bot: true } });
      if (url.endsWith('/getUpdates')) return ok({ ok: true, result: incoming.filter(item => item.update_id >= body.offset) });
      return ok({ ok: true, result: { message_id: 1 } });
    },
  });
  await channels.configure({ provider: 'telegram', enabled: true, token: TELEGRAM, agentId: 'cmo' });
  assert.equal((await channels.check('telegram')).channels.telegram.displayName, 'office_fixture_bot');
  await channels.configure({ provider: 'telegram', ownerId: String(ownerId) });
  await assert.rejects(channels.send({ provider: 'telegram', text: 'Salam' }), /şəxsi söhbətdən/);
  await channels.configure({ provider: 'telegram', ownerId: '' });
  const pairCode = channels.pair('telegram').channels.telegram.pairCode;
  incoming.push(update('/pair ' + pairCode, 55667890, 'group'), update('/pair ' + pairCode));
  await until(() => channels.view().channels.telegram.ownerId === String(ownerId));
  assert.equal(channels.view().channels.telegram.pairCode, null);
  incoming.push(update('Mətn yaz', 77889900), update('/agent copy Necəsən?'));
  await until(() => requests.filter(call => call.path === 'sendMessage').length === 2);
  assert.deepEqual(replied.map(r => [r.agent.id, r.text]), [['copy', 'Necəsən?']]);
  assert.ok(requests.filter(call => call.path === 'sendMessage').every(call => call.body.chat_id === String(ownerId)));
  assert.equal(requests.findLast(call => call.path === 'sendMessage').body.text, 'Cavid: Salam!');
  assert.equal(channels.view().channels.telegram.agentId, 'copy');
  assert.ok(requests.some(call => call.path === 'getUpdates' && call.body.offset > 400));
});

test('demo rejimi, bloklanan kanal və dəyişən ünvan xarici göndərişə keçmir', async t => {
  let runtime = 'mock';
  let release;
  const work = new Promise(resolve => { release = resolve; });
  const { channels, sent } = await fixture(t, { mode: () => runtime, reply: () => work });
  await channels.configure(WHATSAPP);
  await assert.rejects(channels.check('whatsapp'), /demo/);
  await assert.rejects(channels.webhookEvent(...meta()), { code: 404 });
  assert.equal(sent.length, 0);

  runtime = 'live';
  await channels.webhookEvent(...meta());
  await until(() => channels.view().channels.whatsapp.lastDelivery?.status === 'working');
  await channels.configure({ provider: 'whatsapp', enabled: false });
  release('Köhnə işin cavabı');
  await until(() => channels.view().channels.whatsapp.lastDelivery?.status === 'closed');
  assert.equal(sent.length, 0);
});

test('WhatsApp istifadəçi adına keçmiş sahib nömrə görünmədən qoşula bilir', async t => {
  const { channels, sent, replied } = await fixture(t);
  await channels.configure({ ...WHATSAPP, ownerNumber: '' });
  const code = channels.pair('whatsapp').channels.whatsapp.pairCode;
  const from = '', fromUserId = 'AZ.13491208655302741918';
  await channels.webhookEvent(...meta({ from, fromUserId, id: 'wamid.PAIR=', body: '/pair ' + code }));
  assert.equal(channels.view().channels.whatsapp.ownerUserId, fromUserId);
  assert.equal(channels.view().channels.whatsapp.pairCode, null);
  await channels.webhookEvent(...meta({ from, fromUserId: 'AZ.43491208655302741918', id: 'wamid.WRONG=' }));
  await channels.webhookEvent(...meta({ from, fromUserId, id: 'wamid.OK=' }));
  await until(() => sent.length === 2);
  assert.equal(replied.length, 1);
  assert.ok(sent.every(([, req]) => JSON.parse(req.body).recipient === fromUserId && !Object.hasOwn(JSON.parse(req.body), 'to')));
});
