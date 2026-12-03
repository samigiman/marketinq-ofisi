// Xərc qeydi: hesablama, iki kvota, korlanmış sətir, naməlum qiymət.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createCost, dayOf } from '../cost.mjs';

const tmp = () => mkdtemp(path.join(tmpdir(), 'xerc-test-'));

test('xərc: çağırışlar cəmlənir, mənbə və işçi üzrə bölünür, fayla yazılır', async () => {
  const dir = await tmp(), file = path.join(dir, 'xerc.jsonl');
  const c = createCost({ file, dailyUsd: 10, socialUsd: 1 });
  await c.record({ source: 'task', agentId: 'copy', model: 'sonnet', usd: 0.25, usage: { input_tokens: 100, output_tokens: 50 } });
  await c.record({ source: 'chat', agentId: 'copy', usd: 0.01 });
  await c.record({ source: 'social', agentId: 'smm', usd: 0.002 });
  const s = c.summary();
  assert.equal(s.today.total, 0.262);
  assert.equal(s.today.bySource.task, 0.25);
  assert.equal(s.today.byAgent.copy, 0.26);
  assert.equal(s.used.work, 0.26, 'sosial iş kvotasına yazılmır');
  assert.equal(s.used.social, 0.002);
  await c.flush();
  const lines = (await readFile(file, 'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(lines.length, 3);
  assert.equal(lines[0].inTok, 100);
  await rm(dir, { recursive: true, force: true });
});

test('xərc: iş kvotası dolanda iş dayanır, sosial kvota ayrıdır', async () => {
  const dir = await tmp();
  const c = createCost({ file: path.join(dir, 'x.jsonl'), dailyUsd: 1, socialUsd: 0.01 });
  await c.record({ source: 'task', usd: 0.6 });
  assert.equal(c.check('task').ok, true);
  await c.record({ source: 'docs', usd: 0.5 });
  assert.equal(c.check('task').ok, false, 'iş kvotası doldu');
  assert.equal(c.check('chat').ok, false);
  assert.equal(c.check('social').ok, true, 'sosial kvota ayrıdır');
  await c.record({ source: 'social', usd: 0.02 });
  assert.equal(c.check('social').ok, false);
  assert.equal(c.check('task').pool, 'work');
  await c.flush();
  await rm(dir, { recursive: true, force: true });
});

test('xərc: dollar limiti söndürülə bilir, qiyməti naməlum olanlar çağırış sayına daxildir', async () => {
  const dir = await tmp();
  const off = createCost({ file: path.join(dir, 'a.jsonl'), dailyUsd: 0, socialUsd: 0 });
  await off.record({ source: 'task', usd: 999 });
  assert.equal(off.check('task').ok, true);
  await off.flush();
  const c = createCost({ file: path.join(dir, 'b.jsonl'), dailyUsd: 1, socialUsd: 1 });
  await c.record({ source: 'task', usd: undefined });
  await c.record({ source: 'task', usd: 'abc' });
  const s = c.summary();
  assert.equal(s.today.unknown, 2);
  assert.equal(s.today.total, 0);
  assert.equal(s.callsUsed.work, 2);
  assert.equal(c.check('task').ok, true);
  await c.flush();
  await rm(dir, { recursive: true, force: true });
});

test('xərc: paralel Claude çağırışları eyni qalıq büdcəni istifadə etmir', async () => {
  const dir = await tmp();
  const c = createCost({ file: path.join(dir, 'x.jsonl'), dailyUsd: 0.35, runUsd: 0.2 });
  try {
    const [first, second, blocked] = await Promise.all([
      c.reserve('task', { priced: true }), c.reserve('chat', { priced: true }), c.reserve('task', { priced: true }),
    ]);
    assert.equal(first.budgetUsd, 0.2);
    assert.equal(second.budgetUsd, 0.15);
    assert.equal(blocked.reason, 'usd');
    assert.deepEqual(c.summary().reservations.work, { usd: 0.35, calls: 2 });
    await first.settle({ provider: 'claude', usd: 0.05 });
    await first.settle({ provider: 'claude', usd: 0.05 });
    const third = await c.reserve('task', { priced: true });
    assert.equal(third.budgetUsd, 0.15);
    await Promise.all([third.settle(), second.settle({ provider: 'claude', usd: 0.1 })]);
    assert.deepEqual(c.summary().reservations.work, { usd: 0, calls: 0 });
    assert.equal(c.summary().used.work, 0.15);
  } finally { await c.flush(); await rm(dir, { recursive: true, force: true }); }
});

test('xərc: naməlum qiymətli çağırış limiti paralel sorğulara və restartdan sonra tətbiq olunur', async () => {
  const dir = await tmp(), file = path.join(dir, 'x.jsonl');
  const c = createCost({ file, dailyCalls: 1, socialCalls: 1 });
  try {
    const first = await c.reserve('chat');
    assert.equal(first.budgetUsd, 0);
    assert.equal((await c.reserve('task')).reason, 'calls');
    const social = await c.reserve('social');
    assert.equal(social.ok, true);
    await social.settle();
    await first.settle({ provider: 'codex', usd: null });
    assert.equal(c.summary().used.work, 0);
    await c.flush();
    const restarted = createCost({ file, dailyCalls: 1, socialCalls: 1 });
    await restarted.ready;
    assert.equal((await restarted.reserve('task')).reason, 'calls');
    assert.equal(restarted.check('social').ok, true);
  } finally { await c.flush(); await rm(dir, { recursive: true, force: true }); }
});

test('xərc: yenidən başlayanda bu günün qeydləri bərpa olunur, korlanmış sətir atılır, köhnə gün limitə sayılmır', async () => {
  const dir = await tmp(), file = path.join(dir, 'x.jsonl');
  const t = Date.now(), yesterday = t - 24 * 3600 * 1000;
  await writeFile(file, [
    JSON.stringify({ t, day: dayOf(t), source: 'task', agentId: 'copy', usd: 0.7 }),
    '{"t":1,"day":"2026-',
    JSON.stringify({ t: yesterday, day: dayOf(yesterday), source: 'task', usd: 5 }),
  ].join('\n') + '\n');
  const c = createCost({ file, dailyUsd: 1, socialUsd: 1 });
  await c.ready;
  const s = c.summary();
  assert.equal(s.used.work, 0.7, 'yalnız bu gün');
  assert.equal(s.recent.length, 2, 'dünən də siyahıda');
  assert.equal(c.check('task').ok, true);
  await rm(dir, { recursive: true, force: true });
});

test('xərc: işçinin tokenləri qiymət qaytarmayan provayderdə də ölçülür', async () => {
  const dir = await tmp(), file = path.join(dir, 'x.jsonl');
  try {
    let t = Date.UTC(2026, 10, 1, 12);
    const options = { file, now: () => t };
    const c = createCost(options);
    await c.record({ source: 'task', agentId: 'copy', usd: 5 });
    t = Date.UTC(2026, 11, 4, 12);
    await c.record({ source: 'task', agentId: 'copy', usd: 0.02, usage: { input_tokens: 90, output_tokens: 20 } });
    await c.record({ source: 'chat', agentId: 'copy', provider: 'codex', usage: { input_tokens: 20, output_tokens: 10, cache_read_input_tokens: 8 } });
    await c.record({ source: 'study', agentId: 'smm' });
    await c.flush();
    const restarted = createCost(options); await restarted.ready;
    assert.deepEqual(restarted.agentUsage(30), [
      { agentId: 'copy', calls: 2, pricedCalls: 1, tokenCalls: 2, inputTokens: 110, outputTokens: 30, cacheReadTokens: 8, usd: 0.02, averageUsd: 0.02 },
      { agentId: 'smm', calls: 1, pricedCalls: 0, tokenCalls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, usd: null, averageUsd: null },
    ]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
