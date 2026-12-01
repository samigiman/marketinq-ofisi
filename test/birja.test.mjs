// İş birjası (Cloudflare Worker) yaddaşdakı saxlama ilə: qeydiyyat, göndərmə, təmizləmə, siyahı, atomik götürmə, limitlər, müddət.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle, memStore, validateCv, LIMITS } from '../birja/worker.mjs';

function birja() {
  const store = memStore(); let clock = Date.now();
  const call = async (method, path, { body, token, ip = '1.2.3.4' } = {}) => {
    const headers = { 'content-type': 'application/json', 'cf-connecting-ip': ip };
    if (token) headers.authorization = `Bearer ${token}`;
    const r = await handle(new Request('https://birja.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), { store, now: () => clock });
    return { status: r.status, body: await r.json() };
  };
  return { call, tick: ms => { clock += ms; } };
}
const CV = { name: 'Nicat', role: 'SEO mütəxəssisi', gender: 'm', dept: 'perf', skills: ['SEO', 'Açar sözlər'], persona: { age: 27, from: 'Bakı', bio: 'Saytları axtarışda yuxarı qaldırmağı sevir.' },
  stats: { tasks: 14, accepted: 0.8 }, prevCompany: 'Myshops', reference: 'Səliqəli və vaxtında işləyir.', knowledge: 'Onlayn mağaza üçün kateqoriya səhifələrinin SEO-sunu qurub.' };

test('birja: qeydiyyat, göndərmə, başqasında görünür, birinci götürən alır, ikinci 409, sahibi statusu görür', async () => {
  const b = birja();
  const A = (await b.call('POST', '/v1/register')).body, B = (await b.call('POST', '/v1/register', { ip: '5.6.7.8' })).body, C = (await b.call('POST', '/v1/register', { ip: '9.9.9.9' })).body;
  assert.match(A.token, /^[a-f0-9]{32}\.[a-f0-9]{64}$/);
  const pub = await b.call('POST', '/v1/candidates', { token: A.token, body: { cv: CV } });
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  // sahibinin siyahısında görünmür, başqasında görünür
  assert.equal((await b.call('GET', '/v1/candidates', { token: A.token })).body.length, 0);
  const listB = (await b.call('GET', '/v1/candidates', { token: B.token })).body;
  assert.equal(listB.length, 1); assert.equal(listB[0].cv.name, 'Nicat'); assert.equal(listB[0].cv.prevCompany, 'Myshops');
  assert.equal((await b.call('POST', `/v1/candidates/${pub.body.id}/claim`, { token: A.token })).status, 409, 'öz işçisini götürə bilməz');
  const claim = await b.call('POST', `/v1/candidates/${pub.body.id}/claim`, { token: B.token });
  assert.equal(claim.status, 200); assert.equal(claim.body.cv.knowledge, CV.knowledge);
  assert.equal((await b.call('POST', `/v1/candidates/${pub.body.id}/claim`, { token: C.token })).status, 409, 'ikinci götürən ala bilməz');
  assert.equal((await b.call('GET', '/v1/candidates', { token: C.token })).body.length, 0, 'götürüləndən sonra siyahıdan düşür');
  const mine = (await b.call('GET', '/v1/mine', { token: A.token })).body;
  assert.equal(mine[0].claimed, true);
  assert.equal((await b.call('DELETE', `/v1/candidates/${pub.body.id}`, { token: A.token })).status, 404, 'götürülmüşü geri çəkmək olmaz');
});

test('birja: açarsız və saxta açarla yazmaq olmaz; geri çəkmək olar; 30 gündən sonra siyahıdan düşür', async () => {
  const b = birja();
  const A = (await b.call('POST', '/v1/register')).body;
  assert.equal((await b.call('POST', '/v1/candidates', { body: { cv: CV } })).status, 401);
  assert.equal((await b.call('POST', '/v1/candidates', { token: A.token.slice(0, 33) + 'f'.repeat(64), body: { cv: CV } })).status, 401);
  const id = (await b.call('POST', '/v1/candidates', { token: A.token, body: { cv: CV } })).body.id;
  assert.equal((await b.call('DELETE', `/v1/candidates/${id}`, { token: A.token })).status, 200);
  await b.call('POST', '/v1/candidates', { token: A.token, body: { cv: CV } });
  assert.equal((await b.call('GET', '/v1/candidates')).body.length, 1, 'açarsız oxumaq olar');
  b.tick(31 * 24 * 3600 * 1000);
  assert.equal((await b.call('GET', '/v1/candidates')).body.length, 0, 'müddəti bitib');
});

test('birja: limitlər (qeydiyyat IP başına, göndərmə ofis başına)', async () => {
  const b = birja();
  for (let i = 0; i < LIMITS.register[0]; i++) assert.equal((await b.call('POST', '/v1/register', { ip: '7.7.7.7' })).status, 200);
  assert.equal((await b.call('POST', '/v1/register', { ip: '7.7.7.7' })).status, 429);
  const A = (await b.call('POST', '/v1/register')).body;
  for (let i = 0; i < LIMITS.publish[0]; i++) assert.equal((await b.call('POST', '/v1/candidates', { token: A.token, body: { cv: CV } })).status, 200);
  assert.equal((await b.call('POST', '/v1/candidates', { token: A.token, body: { cv: CV } })).status, 429);
});

test('CV təmizlənməsi: HTML, link, e-poçt, telefon, kobud söz və uzun mətn rədd olunur', () => {
  assert.equal(validateCv(CV).ok, true);
  const bad = [
    { name: '<b>Nicat</b>' }, { reference: 'Ətraflı: https://spam.example' }, { reference: 'yaz: nicat@mail.az' }, { reference: 'Zəng: +994 50 123 45 67' },
    { reference: 'siktir' }, { knowledge: 'a'.repeat(701) }, { name: '' }, { name: '123' }, { persona: { bio: 'x'.repeat(401) } },
  ];
  for (const patch of bad) assert.equal(validateCv({ ...CV, ...patch, persona: { ...CV.persona, ...(patch.persona || {}) } }).ok, false, JSON.stringify(patch));
  const v = validateCv({ ...CV, extra: 'atılır', persona: { ...CV.persona, age: 300 } });
  assert.equal(v.cv.extra, undefined, 'tanınmayan sahə atılır');
  assert.equal(v.cv.persona.age, undefined, 'qeyri-real yaş atılır');
});
