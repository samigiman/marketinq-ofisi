// Yaddaş modulu: əhəmiyyət, yazma qərarı, əks etdirmə, ümumiləşdirmə, oxunuş keşi. Saxta saat, Ruflo və Claude yoxdur.
process.env.MEMORY_RUFLO = '0';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, appendFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createMemory } from '../memory.mjs';
import { DAY } from '../forget.mjs';

async function setup() {
  const dir = await mkdtemp(path.join(tmpdir(), 'yaddas-'));
  const clk = { t: 1_700_000_000_000 };
  const m = createMemory(dir, path.join(dir, 'yaddas'), { now: () => clk.t });
  await m.init();
  return { m, clk, dir, ydir: path.join(dir, 'yaddas'), done: async () => { await m.flush(); await rm(dir, { recursive: true, force: true }); } };
}
const lines = async f => (await readFile(f, 'utf8').catch(() => '')).split('\n').filter(Boolean);

test('write: imp yazılır, opts.importance üstünlük qazanır', async () => {
  const { m, done } = await setup();
  try {
    const a = await m.write('cmo', 'Rəhbər mənə tapşırıq verdi: büdcə 3000 manat, son tarix cümə', 'tapşırıq');
    assert.equal(a.op, 'add');
    assert.ok(a.item.imp >= 9);
    const b = await m.write('cmo', 'Mırmır klaviaturamın üstündə yatdı', 'sosial', { importance: 7 });
    assert.equal(b.item.imp, 7);
    const c = await m.write('cmo', 'başqa bir şey', 'sosial', { importance: 99 });
    assert.equal(c.item.imp, 10);
    assert.equal((await m.list('cmo'))[0].imp, a.item.imp);
  } finally { await done(); }
});

test('əhval: güclü emosiya gündəlik xatirəni gec soldurur, iş xatirəsinə təsir etmir', async () => {
  const { m, clk, done } = await setup();
  try {
    await m.write('a', 'Mırmır klaviaturamın üstündə yatdı', 'sosial', { mood: 0.5 });
    await m.write('a', 'Qəhvə maşını xarab oldu hamı çay içdi', 'sosial', { mood: 0.95 });
    await m.write('a', 'Rəhbər kampaniya üçün slogan istədi', 'is', { mood: 1 });
    clk.t += 3 * DAY; // gündəlik: s=3 → R=e^-1≈0.37 (dumanlı); əhvalla s=4.8 → R≈0.54 (aydın)
    const l = await m.list('a');
    assert.equal(l[0].stage, 'dumanlı');
    assert.equal(l[1].stage, 'aydın');
    assert.equal(l[2].stage, 'is');
  } finally { await done(); }
});

test('write: >=0.85 NOOP, 0.6-0.85 UPDATE, qalanı ADD', async () => {
  const { m, clk, done } = await setup();
  try {
    const first = await m.write('a', 'Rəhbər Novruz kampaniyasının sloqanını bəyəndi və təsdiqlədi bu gün', 'sohbet');
    assert.equal(first.op, 'add');
    clk.t += 1000;
    // eyni mətn (durğu/registr fərqi): NOOP
    const same = await m.write('a', 'rəhbər novruz kampaniyasının sloqanını bəyəndi və təsdiqlədi, bu gün!', 'sohbet');
    assert.equal(same.op, 'noop');
    assert.equal(same.item.id, first.item.id);
    assert.equal(await m.count('a'), 1);
    // 8 ortaq söz / 10 birləşmə = 0.8: UPDATE (id qalır, t köhnə -> since)
    const upd = await m.write('a', 'Rəhbər Novruz kampaniyasının sloqanını bəyəndi və təsdiqlədi sabah ictimaiyyətə açıqlayacağıq', 'sohbet');
    assert.equal(upd.op, 'update');
    assert.equal(upd.item.id, first.item.id);
    assert.equal(upd.item.since, first.item.t);
    assert.equal(upd.item.t, clk.t);
    assert.match(upd.item.text, /açıqlayacağıq/);
    assert.equal(await m.count('a'), 1);
    assert.match((await m.list('a'))[0].text, /açıqlayacağıq/);
    // fərqli mətn: ADD; fərqli növ: ADD
    assert.equal((await m.write('a', 'Büdcə hesabatı gələn həftə hazır olmalıdır', 'sohbet')).op, 'add');
    assert.equal((await m.write('a', 'Rəhbər Novruz kampaniyasının sloqanını bəyəndi və təsdiqlədi bu gün', 'xeber')).op, 'add');
    assert.equal(await m.count('a'), 3);
  } finally { await done(); }
});

test('write: sosial yalnız eyni mətndə NOOP; qayda/heyet üstünə yazılmır; unudulmuş xatirə canlanır', async () => {
  const { m, clk, done } = await setup();
  try {
    const s1 = await m.write('a', 'Ulduzgram-da paylaşdım səhər qəhvəsi çox ləzzətli idi', 'sosial');
    assert.equal((await m.write('a', 'Ulduzgram-da paylaşdım səhər qəhvəsi çox ləzzətli idi', 'sosial')).op, 'noop');
    assert.equal((await m.write('a', 'Ulduzgram-da paylaşdım səhər qəhvəsi çox ləzzətli idi!!! əla', 'sosial')).op, 'update');
    // heyet: Aysel və Murad çıxarılması bir-birini əvəz etməsin
    await m.write('a', 'Aysel (kopirayter) işdən çıxarıldı. Ofisdə hamı narahatdır, növbəti kim olacaq?', 'heyet');
    assert.equal((await m.write('a', 'Murad (dizayner) işdən çıxarıldı. Ofisdə hamı narahatdır, növbəti kim olacaq?', 'heyet')).op, 'add');
    // unudulmuş xatirə yenidən yazılanda canlanır (noop yox, update)
    clk.t += 40 * DAY;
    assert.equal((await m.list('a')).find(v => v.id === s1.item.id).stage, 'unudulub');
    const r = await m.write('a', 'Ulduzgram-da paylaşdım səhər qəhvəsi çox ləzzətli idi!!! əla', 'sosial');
    assert.equal(r.op, 'update');
    assert.notEqual((await m.list('a')).find(v => v.id === s1.item.id).stage, 'unudulub');
  } finally { await done(); }
});

test('remember: köhnə imza işləyir, promise qaytarır, təkrarı yığmır; bir anda çoxlu yazma itmir', async () => {
  const { m, done } = await setup();
  try {
    const p = m.remember('a', 'Bu gün ilk iş günüm idi', 'heyet');
    assert.ok(p instanceof Promise);
    assert.equal(await p, undefined);
    await Promise.all(Array.from({ length: 30 }, (_, i) => m.remember('b', `Tamamilə fərqli mövzu nömrə${i}x${'q'.repeat(i)} abc${i}${i}`, 'qeyd')));
    assert.equal(await m.count('b'), 30);
    await m.remember('c', 'Eyni cümlə təkrar gəldi', 'qeyd'); await m.remember('c', 'Eyni cümlə təkrar gəldi', 'qeyd');
    assert.equal(await m.count('c'), 1);
  } finally { await done(); }
});

test('əks etdirmə: impSum yığılır, hədd keçəndə due, reflect dusunce yazır və sıfırlayır; xəta atmır', async () => {
  const { m, clk, ydir, done } = await setup();
  try {
    assert.equal(m.reflectionDue('a', 40), false);
    for (let i = 0; i < 6; i++) { clk.t += 10; await m.write('a', `Rəhbər mənə tapşırıq verdi: məhsul${i}x${'q'.repeat(i)} üçün büdcə ${1000 + i} manat son tarix cümə ${['alma', 'armud', 'nar', 'heyva', 'gilas', 'üzüm'][i]} ${['kitab', 'stol', 'pəncərə', 'divar', 'yağış', 'günəş'][i]}`, 'tapşırıq'); }
    const sum = m.metaOf('a').impSum;
    assert.ok(sum >= 40, String(sum));
    assert.equal(m.reflectionDue('a'), true);
    assert.equal(m.reflectionDue('a', sum + 1), false);

    // summarize xətası: null, sıfırlanmır
    assert.equal(await m.reflect('a', async () => { throw new Error('claude yoxdur'); }), null);
    assert.equal(m.reflectionDue('a'), true);
    assert.equal(await m.reflect('a', async () => ''), null);
    assert.equal(m.reflectionDue('a'), true);

    let seen;
    clk.t += 10;
    const it = await m.reflect('a', async (items, hint) => { seen = { items, hint }; return 'Bu həftə çox tapşırıq aldım.  Rəhbər büdcəyə həssasdır.'; });
    assert.equal(seen.hint, 'dusunce');
    assert.equal(seen.items.length, 6);
    assert.ok(seen.items.every((x, i, a) => !i || a[i - 1].t <= x.t), 'xronoloji');
    assert.equal(it.kind, 'dusunce'); assert.equal(it.cls, 'is'); assert.equal(it.imp, 8);
    assert.equal(it.text, 'Bu həftə çox tapşırıq aldım. Rəhbər büdcəyə həssasdır.');
    assert.equal(m.reflectionDue('a'), false);
    assert.equal(m.metaOf('a').lastReflect, clk.t);
    assert.equal(JSON.parse(await readFile(path.join(ydir, 'a.meta.json'), 'utf8')).impSum, 0);

    // düşüncə özü əks etdirməni tətikləmir; yeni xatirə yoxdursa reflect null
    assert.equal(m.reflectionDue('a', 1), false);
    assert.equal(await m.reflect('a', async () => 'x'), null);
  } finally { await done(); }
});

test('əks etdirmə: 30-dan çoxdursa ən vacib 30 ötürülür; meta yenidən yükləndikdə qalır', async () => {
  const { m, clk, dir, ydir, done } = await setup();
  try {
    for (let i = 0; i < 40; i++) { clk.t += 10; await m.write('a', `fərqli hadisə ${'abcdefghijklmnopqrstuvwxyz'[i % 26]}${i}zz məzmun${i}`, 'qeyd', { importance: i < 10 ? 1 : 5 }); }
    let got;
    await m.reflect('a', async items => { got = items; return 'ok'; });
    assert.equal(got.length, 30);
    assert.ok(got.every(x => x.imp === 5), 'ən aşağı əhəmiyyətlilər düşür');
    const m2 = createMemory(dir, ydir, { now: () => clk.t });
    assert.equal(m2.metaOf('a').lastReflect, m.metaOf('a').lastReflect);
  } finally { await done(); }
});

async function seedOld(m, clk, agent, n, kind = 'is', tag = 'layihə') {
  for (let i = 0; i < n; i++) { clk.t += 1000; await m.write(agent, `Rəhbər mənə iş verdi: ${tag}${i}x üçün plan${i}q və hesabat${i}z hazırladım`, kind); }
}

test('ümumiləşdirmə: köhnələr arxivə köçür, canlı kiçilir, bilik yazılır, ikinci dəfə heç nə etmir', async () => {
  const { m, clk, ydir, done } = await setup();
  try {
    await seedOld(m, clk, 'a', 60);
    await m.write('a', 'Rəhbər dedi: loqo həmişə böyük olsun', 'qayda');
    await m.write('a', 'Köhnə düşüncə qeydi burada', 'dusunce');
    await m.write('a', 'Mırmır yatdı klaviatura üstündə', 'sosial');
    clk.t += 20 * DAY;
    await seedOld(m, clk, 'a', 10, 'is', 'yeni'); // yenilər
    assert.equal(await m.count('a'), 73);
    const calls = [];
    const sum = async (items, hint) => { calls.push({ n: items.length, hint }); return `${items.length} iş: Rəhbər plan və hesabat sevir`; };
    const r = await m.consolidate('a', sum, { minAgeDays: 14, keepRecent: 10 });
    assert.deepEqual(calls.map(c => c.n), [25, 25, 10]);
    assert.ok(calls.every(c => c.hint === 'bilik'));
    assert.equal(r.archived, 60);
    assert.equal(r.batches, 3);
    assert.equal(r.notes.length, 3);

    // canlı: 73 - 60 + 3 bilik; qorunan növlər yerindədir
    const live = await m.list('a');
    assert.equal(live.length, 16);
    assert.equal(live.filter(x => x.kind === 'bilik').length, 3);
    for (const k of ['qayda', 'dusunce', 'sosial']) assert.equal(live.filter(x => x.kind === k).length, 1);
    const bil = live.find(x => x.kind === 'bilik');
    assert.match(bil.text, /^Ümumiləşmiş bilik: 25 iş/);
    assert.equal(bil.cls, 'is'); assert.equal(bil.imp, 9);
    assert.equal(bil.stage, 'is');

    // arxiv: heç nə silinməyib
    const arx = await lines(path.join(ydir, 'a.arxiv.jsonl'));
    assert.equal(arx.length, 60);
    const a0 = JSON.parse(arx[0]);
    assert.match(a0.text, /layihə0x/); assert.ok(a0.bilik && a0.arxivT);
    assert.equal((await m.archived('a')).length, 60);
    // canlı faylda arxivlənmiş yoxdur
    assert.equal((await lines(path.join(ydir, 'a.jsonl'))).length, 16);
    assert.ok(!(await m.recent('a', 100)).some(x => /layihə0x/.test(x.text)));
    assert.ok(!(await m.vivid('a', 100)).some(x => /layihə0x/.test(x.text)));

    // sweep arxiv faylına toxunmur (agent kimi sayılmır)
    await m.sweep(); await m.flush();
    assert.ok(!existsSync(path.join(ydir, 'a.arxiv.guc.json')));

    // idempotent
    calls.length = 0;
    const r2 = await m.consolidate('a', sum, { minAgeDays: 14, keepRecent: 10 });
    assert.equal(r2.archived, 0); assert.equal(calls.length, 0);
    assert.equal(await m.count('a'), 16);
    assert.equal((await lines(path.join(ydir, 'a.arxiv.jsonl'))).length, 60);
  } finally { await done(); }
});

test('ümumiləşdirmə: summarize uğursuz olarsa heç nə itmir; yaş və keepRecent qorunur', async () => {
  const { m, clk, done } = await setup();
  try {
    await seedOld(m, clk, 'a', 30);
    clk.t += 20 * DAY;
    const r = await m.consolidate('a', async () => { throw new Error('yox'); }, { minAgeDays: 14, keepRecent: 5 });
    assert.equal(r.archived, 0); assert.equal(r.failed, 1);
    assert.equal(await m.count('a'), 30);
    assert.equal((await m.archived('a')).length, 0);
    // hələ gənc (minAgeDays 30) → toxunulmur
    let called = 0;
    const r2 = await m.consolidate('a', async () => { called++; return 'x'; }, { minAgeDays: 30, keepRecent: 5 });
    assert.equal(r2.archived, 0); assert.equal(called, 0);
    // keepRecent hamısından böyükdür → toxunulmur
    assert.equal((await m.consolidate('a', async () => { called++; return 'x'; }, { keepRecent: 60 })).archived, 0);
    assert.equal(called, 0);
    // uğurlu: 25 qalır -> 5 ən yeni qorunur
    const ok = await m.consolidate('a', async items => `${items.length} qeyd`, { minAgeDays: 14, keepRecent: 5 });
    assert.equal(ok.archived, 25);
    assert.equal((await m.list('a')).filter(x => x.kind !== 'bilik').length, 5);
  } finally { await done(); }
});

test('ümumiləşdirmə: sosial/gündəlik toxunulmaz; yazma ümumiləşdirmə zamanı itmir', async () => {
  const { m, clk, done } = await setup();
  try {
    for (let i = 0; i < 5; i++) { clk.t += 10; await m.write('a', `söhbət${i}x gündəlik mövzu${i}q əhvalat${i}z`, 'sosial'); }
    await seedOld(m, clk, 'a', 3);
    clk.t += 30 * DAY;
    let release; const gate = new Promise(r => (release = r));
    const p = m.consolidate('a', async () => { await gate; return 'ümumi'; }, { minAgeDays: 14, keepRecent: 0 });
    await new Promise(r => setTimeout(r, 20));
    await m.write('a', 'Gözlənilməz yeni qeyd bu anda yazıldı tamamilə', 'qeyd'); // summarize gözləyərkən
    release();
    const r = await p;
    assert.equal(r.archived, 3);
    const live = await m.list('a');
    assert.equal(live.filter(x => x.kind === 'sosial').length, 5);
    assert.ok(live.some(x => /Gözlənilməz/.test(x.text)));
  } finally { await done(); }
});

test('vivid/recent: köhnə bilik və düşüncə qeydləri qabağa çəkilir, forma dəyişmir', async () => {
  const { m, clk, done } = await setup();
  try {
    await m.write('a', 'Ümumiləşmiş bilik: Rəhbər qısa mətn sevir', 'bilik');
    await m.write('a', 'Mən bu həftə çox öyrəndim', 'dusunce');
    for (let i = 0; i < 12; i++) { clk.t += 10; await m.write('a', `adi hadisə${i}x söz${i}q mövzu${i}z`, 'qeyd'); }
    for (const fn of [m.vivid, m.recent]) {
      const v = await fn('a', 6);
      assert.equal(v.length, 6);
      assert.ok(v.some(x => x.kind === 'bilik') && v.some(x => x.kind === 'dusunce'), 'pinlənib');
      assert.ok(v.every((x, i, a) => !i || a[i - 1].t <= x.t));
      assert.equal(v[v.length - 1].text, 'adi hadisə11x söz11q mövzu11z', 'ən yeni qalır');
    }
    const v = (await m.vivid('a', 6))[0];
    assert.ok('shown' in v && 'stage' in v && 'id' in v);
    assert.equal((await m.recent('a', 3)).length, 3);
  } finally { await done(); }
});

test('oxunuş keşi: kənar redaktə və öz yazılarımız dərhal görünür; korlanmış sətir yalnız özünü atır', async () => {
  const { m, clk, ydir, done } = await setup();
  try {
    await m.write('a', 'Birinci xatirə tamamilə unikal mətn', 'qeyd');
    assert.equal(await m.count('a'), 1);
    assert.equal(await m.count('a'), 1); // keşdən
    const f = path.join(ydir, 'a.jsonl');
    await appendFile(f, '{"t":5,"id":"5","kind":"qeyd","cls":"gundelik","text":"kənardan əlavə"}\n');
    assert.equal(await m.count('a'), 2, 'kənar əlavə görünür');
    await appendFile(f, '{bu yarımçıq json\n');
    await appendFile(f, 'null\n42\n');
    assert.equal(await m.count('a'), 2, 'korlanmış sətir atılır');
    await m.write('a', 'Üçüncü tamam fərqli sözlər burada', 'qeyd');
    assert.equal(await m.count('a'), 3, 'öz yazımız keşi yeniləyir');
    // UPDATE (rewrite) korlanmış sətri qoruyur
    assert.equal((await m.write('a', 'Üçüncü tamam fərqli sözlər burada artıq', 'qeyd')).op, 'update');
    assert.ok((await readFile(f, 'utf8')).includes('{bu yarımçıq json'));
    assert.equal(await m.count('a'), 3);
    // eyni ölçülü kənar dəyişiklik də görünür (fayl yenidən yazılır → mtime/inode)
    const raw = await readFile(f, 'utf8');
    await new Promise(r => setTimeout(r, 15));
    await writeFile(f, raw.replace('kənardan', 'kənarına'));
    assert.match((await m.list('a')).map(x => x.text).join('|'), /kənarına əlavə/);
    // fayl silinəndə boş
    await rm(f);
    assert.equal(await m.count('a'), 0);
    // köhnə format: imp/id/cls yoxdur
    await writeFile(f, '{"t":9,"kind":"is","text":"Rəhbər kampaniya istədi"}\n');
    const l = await m.list('a');
    assert.equal(l[0].id, '9'); assert.equal(l[0].cls, 'is'); assert.ok(l[0].imp >= 1);
  } finally { await done(); }
});
