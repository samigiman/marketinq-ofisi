// Ruflo köçürməsi (backfill): saxta ruflo ikilisi ilə. Əsl Ruflo çağırılmır, model endirilmir.
process.env.MEMORY_MODEL = 'minilm'; // e5 modelini endirməsin
process.env.BACKFILL_MS = '3600000';
delete process.env.MEMORY_RUFLO;
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, mkdir, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createMemory } from '../memory.mjs';

// Saxta ruflo: store/delete/list/search əmrlərini fake/db.json-da saxlayır, hər çağırışı fake/calls.jsonl-ə yazır.
// fake/mode faylı: "fail" (hamısı xəta ilə bitir), "nolist" (yalnız list xətalıdır).
const FAKE = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const fd = path.join(path.dirname(__filename), '..', '..', 'fake');
const a = process.argv.slice(2);
fs.appendFileSync(path.join(fd, 'calls.jsonl'), JSON.stringify(a) + '\\n');
let mode = ''; try { mode = fs.readFileSync(path.join(fd, 'mode'), 'utf8').trim(); } catch {}
const opt = n => { const i = a.indexOf(n); return i < 0 ? undefined : a[i + 1]; };
const f = path.join(fd, 'db.json'); let db = {}; try { db = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
const save = () => fs.writeFileSync(f, JSON.stringify(db));
if (mode === 'fail' || (mode === 'nolist' && a[1] === 'list')) { console.error('ruflo xətası'); process.exit(1); }
const k = opt('-k'), n = opt('-n');
if (a[1] === 'store') { db[n + '/' + k] = opt('--value'); save(); console.log('stored'); }
else if (a[1] === 'delete') { delete db[n + '/' + k]; save(); console.log('deleted'); }
else if (a[1] === 'list') { console.log(JSON.stringify({ entries: Object.keys(db).filter(x => x.startsWith(n + '/')).map(x => ({ key: x.slice(n.length + 1), namespace: n })) })); }
else if (a[1] === 'search') { console.log(JSON.stringify({ results: [] })); }
`;

async function setup() {
  const root = await mkdtemp(path.join(tmpdir(), 'rfbf-'));
  await mkdir(path.join(root, 'node_modules', '.bin'), { recursive: true });
  await mkdir(path.join(root, 'fake'), { recursive: true });
  const bin = path.join(root, 'node_modules', '.bin', 'ruflo');
  await writeFile(bin, FAKE); await chmod(bin, 0o755);
  const clk = { t: 1_700_000_000_000 };
  const ydir = path.join(root, 'yaddas');
  const m = createMemory(root, ydir, { now: () => clk.t });
  await m.init(); // ready=true (minilm: model endirilmir); ilk backfill boşdur
  await m.whenReady(10000);
  await m.flush();
  const fake = path.join(root, 'fake');
  const calls = async () => (await readFile(path.join(fake, 'calls.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map(l => JSON.parse(l));
  const stores = async () => (await calls()).filter(c => c[1] === 'store').map(c => c[c.indexOf('-k') + 1]);
  const db = async () => JSON.parse(await readFile(path.join(fake, 'db.json'), 'utf8').catch(() => '{}'));
  const mode = v => writeFile(path.join(fake, 'mode'), v);
  const rf = async id => JSON.parse(await readFile(path.join(ydir, `${id}.rf.json`), 'utf8'));
  return { m, clk, root, ydir, calls, stores, db, mode, rf, done: async () => { await m.flush(); await rm(root, { recursive: true, force: true }); } };
}
const notReady = m => { m.ruflo.ready = false; };
const ready = m => { m.ruflo.ready = true; };

test('hazır olanda yazılanlar Ruflo-ya düşür və .rf.json-da izlənir', async () => {
  const { m, stores, rf, done } = await setup();
  try {
    assert.ok(m.ruflo.available && m.ruflo.ready);
    const r = await m.write('a', 'Rəhbər Novruz kampaniyası üçün sloqan istədi', 'is');
    await m.flush();
    assert.deepEqual(await stores(), [`a-${r.item.id}`]);
    assert.deepEqual((await rf('a')).ids, [r.item.id]);
    assert.ok((await rf('a')).at > 0);
  } finally { await done(); }
});

test('hazır olmayanda yazılan xatirələr backfill ilə Ruflo-ya köçür; ikinci dəfə heç nə yazılmır', async () => {
  const { m, stores, db, done } = await setup();
  try {
    notReady(m);
    const x = await m.write('a', 'Birinci xatirə: büdcə üç min manat', 'is');
    const y = await m.write('b', 'İkinci xatirə: fotoqraf cümə günü gəlir', 'is');
    await m.flush();
    assert.deepEqual(await stores(), []);
    ready(m);
    const r1 = await m.backfill({ waitMs: 0 });
    assert.deepEqual(r1, { stored: 2, remaining: 0, failed: 0 });
    assert.deepEqual((await stores()).sort(), [`a-${x.item.id}`, `b-${y.item.id}`]);
    assert.ok((await db())[`ofis-a/a-${x.item.id}`]);
    assert.equal(m.ruflo.backfill.remaining, 0);
    assert.equal(m.ruflo.backfill.stored, 2);
    assert.ok(m.ruflo.backfill.at > 0);
    const before = (await stores()).length;
    const r2 = await m.backfill({ waitMs: 0 });
    assert.deepEqual(r2, { stored: 0, remaining: 0, failed: 0 });
    assert.equal((await stores()).length, before);
  } finally { await done(); }
});

test('Ruflo xətasında yazılanlar sonra tamamlanır; xəta backfill-i atmır', async () => {
  const { m, mode, stores, done } = await setup();
  try {
    await mode('fail');
    const x = await m.write('a', 'Ruflo yıxılanda yazılan xatirə', 'is');
    await m.flush();
    const bad = await m.backfill({ waitMs: 0 });
    assert.equal(bad.stored, 0);
    assert.equal(bad.failed, 1);
    assert.equal(bad.remaining, 1);
    assert.equal(m.ruflo.backfill.remaining, 1);
    await mode('');
    const ok = await m.backfill({ waitMs: 0 });
    assert.deepEqual(ok, { stored: 1, remaining: 0, failed: 0 });
    assert.ok((await stores()).includes(`a-${x.item.id}`));
  } finally { await done(); }
});

test('Ruflo hazır deyilsə backfill gözləmədən qayıdır və qalığı bildirir', async () => {
  const { m, done } = await setup();
  try {
    notReady(m);
    await m.write('a', 'Hələ model yoxdur', 'is');
    const r = await m.backfill({ waitMs: 0 });
    assert.deepEqual(r, { stored: 0, remaining: 1, failed: 0 });
    assert.equal(m.ruflo.backfill.remaining, 1);
  } finally { await done(); }
});

test('limit: hər çağırışda ən çox limit qədər; remaining düzgün', async () => {
  const { m, done } = await setup();
  try {
    notReady(m);
    for (let i = 0; i < 5; i++) await m.write('a', `Fərqli xatirə nömrə ${i} tamam başqa sözlər ${'x'.repeat(i + 1)}${i * 7}`, 'is', { dedupe: false });
    ready(m);
    assert.deepEqual(await m.backfill({ limit: 2, waitMs: 0 }), { stored: 2, remaining: 3, failed: 0 });
    assert.deepEqual(await m.backfill({ limit: 2, waitMs: 0 }), { stored: 2, remaining: 1, failed: 0 });
    assert.deepEqual(await m.backfill({ limit: 2, waitMs: 0 }), { stored: 1, remaining: 0, failed: 0 });
    assert.equal(m.ruflo.backfill.stored, 5);
  } finally { await done(); }
});

test('update və consolidate .rf.json-u sinxron saxlayır', async () => {
  const { m, clk, rf, ydir, done } = await setup();
  try {
    const a = await m.write('a', 'Rəhbər Novruz kampaniyasının sloqanını bəyəndi və təsdiqlədi bu gün', 'sohbet');
    await m.flush();
    assert.deepEqual((await rf('a')).ids, [a.item.id]);
    // update: id qalır (Ruflo-da silinib yenidən yazılır)
    clk.t += 1000;
    const u = await m.write('a', 'Rəhbər Novruz kampaniyasının sloqanını bəyəndi və təsdiqlədi bu gün amma rəngi', 'sohbet');
    assert.equal(u.op, 'update');
    await m.flush();
    assert.deepEqual((await rf('a')).ids, [a.item.id]);
    // hazır olmayanda update: köhnə id çıxarılır ki, backfill yeni mətni yazsın
    notReady(m);
    clk.t += 1000;
    const u2 = await m.write('a', 'Rəhbər Novruz kampaniyasının sloqanını bəyəndi və təsdiqlədi amma rəngi şrift dəyişdi', 'sohbet');
    assert.equal(u2.op, 'update');
    await m.flush();
    assert.deepEqual((await rf('a')).ids, []);
    ready(m);
    assert.equal((await m.backfill({ waitMs: 0 })).stored, 1);
    await m.flush();
    assert.deepEqual((await rf('a')).ids, [a.item.id]);

    // consolidate: arxivə köçənlər çıxır, yeni bilik qeydi Ruflo-ya düşür
    const olds = [];
    for (let i = 0; i < 3; i++) olds.push(await m.write('c', `Köhnə iş xatirəsi nömrə ${i} ${'q'.repeat(i + 1)} müştəri görüşü barədə ${i * 13}`, 'is', { dedupe: false }));
    await m.flush();
    assert.equal((await rf('c')).ids.length, 3);
    clk.t += 30 * 86400000;
    const res = await m.consolidate('c', async () => 'Üç müştəri görüşü oldu', { minAgeDays: 14, keepRecent: 0 });
    assert.equal(res.archived, 3);
    await m.flush();
    const ids = (await rf('c')).ids;
    for (const o of olds) assert.ok(!ids.includes(o.item.id));
    assert.deepEqual(ids, [res.notes[0].id]);
    assert.ok(ydir);
  } finally { await done(); }
});

test('unudulmuş xatirə backfill ilə Ruflo-ya yazılmır', async () => {
  const { m, clk, stores, done } = await setup();
  try {
    notReady(m);
    const g = await m.write('a', 'Mırmır klaviaturamın üstündə yatdı', 'sosial');
    clk.t += 400 * 86400000; // gündəlik xatirə tam unudulur
    assert.equal((await m.list('a'))[0].stage, 'unudulub');
    await m.sweep();
    ready(m);
    const r = await m.backfill({ waitMs: 0 });
    assert.deepEqual(r, { stored: 0, remaining: 0, failed: 0 });
    assert.ok(!(await stores()).includes(`a-${g.item.id}`));
  } finally { await done(); }
});

test('korlanmış .rf.json tolere olunur: naməlum sayılır, Ruflo-nun siyahısından soruşulur', async () => {
  const { m, ydir, calls, stores, done } = await setup();
  try {
    notReady(m);
    const x = await m.write('a', 'Birinci xatirə korlanma testi üçün', 'is');
    await writeFile(path.join(ydir, 'a.rf.json'), '{ yarımçıq');
    await m.flush();
    ready(m);
    // yeni modul nümunəsi korlanmış faylı yenidən oxuyur; Ruflo-da x yoxdur → yazılır
    const r = await m.backfill({ waitMs: 0 });
    assert.deepEqual(r, { stored: 1, remaining: 0, failed: 0 });
    assert.ok((await calls()).some(c => c[1] === 'list'));
    assert.deepEqual(await stores(), [`a-${x.item.id}`]);
  } finally { await done(); }
});

test('.rf.json olmayan agent (köhnə versiya): Ruflo-da artıq olanlar təkrar yazılmır, çatışanlar yazılır', async () => {
  const { m, ydir, root, stores, mode, rf, done } = await setup();
  try {
    const x = await m.write('a', 'Köhnə versiyadan qalan xatirə bir', 'is', { dedupe: false });
    const y = await m.write('a', 'Köhnə versiyada Ruflo-ya düşməyən başqa xatirə iki', 'is', { dedupe: false });
    await m.flush();
    // .rf.json-u sil: köhnə versiyanı təqlid; y-ni saxta bazadan sil
    await rm(path.join(ydir, 'a.rf.json'));
    const dbf = path.join(root, 'fake', 'db.json');
    const d = JSON.parse(await readFile(dbf, 'utf8')); delete d[`ofis-a/a-${y.item.id}`]; await writeFile(dbf, JSON.stringify(d));
    const fresh = createMemory(root, ydir);
    fresh.ruflo.ready = true;
    const before = (await stores()).length;
    const r = await fresh.backfill({ waitMs: 0 });
    assert.deepEqual(r, { stored: 1, remaining: 0, failed: 0 });
    assert.deepEqual((await stores()).slice(before), [`a-${y.item.id}`]);
    await fresh.flush();
    assert.deepEqual((await rf('a')).ids.sort(), [x.item.id, y.item.id].sort());

    // siyahı əmri yoxdursa: hamısı yenidən yazılır (upsert), sonra fayl yazılır
    await rm(path.join(ydir, 'a.rf.json'));
    await mode('nolist');
    const f2 = createMemory(root, ydir); f2.ruflo.ready = true;
    assert.deepEqual(await f2.backfill({ waitMs: 0 }), { stored: 2, remaining: 0, failed: 0 });
    await f2.flush();
    assert.equal((await rf('a')).ids.length, 2);
  } finally { await done(); }
});

test('ruflo mövcud deyilsə (MEMORY_RUFLO=0 kimi) backfill heç nə etmir', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'rfbf-'));
  try {
    const m = createMemory(root, path.join(root, 'yaddas'));
    await m.init();
    await m.write('a', 'yalnız yerli', 'is');
    assert.deepEqual(await m.backfill({ waitMs: 0 }), { stored: 0, remaining: 0, failed: 0 });
  } finally { await rm(root, { recursive: true, force: true }); }
});
