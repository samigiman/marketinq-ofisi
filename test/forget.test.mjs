// Unudaraq öyrənmə: saxta saatla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { classify, stageOf, gist, DAY, importanceOf, moodFactor, jaccard, tokens } from '../forget.mjs';
import { createMemory } from '../memory.mjs';

test('sinif: iş tam qalır, söhbət Rəhbərin sözünə görə, sosial həmişə gündəlik', () => {
  assert.equal(classify('is', 'nə olursa'), 'is');
  assert.equal(classify('sohbet', 'Rəhbər mənimlə danışdı: "kampaniya necə gedir?" Mən dedim: yaxşı'), 'is');
  assert.equal(classify('sohbet', 'Rəhbər mənimlə danışdı: "hava necədir?" Mən dedim: plan qururuq'), 'rehber');
  assert.equal(classify('sosial', 'Bu gün post hazırladım'), 'gundelik');
  assert.equal(classify('heyet', 'işdən çıxarıldı'), 'hadise');
});

test('dumanlı xatirədə detallar gedir', () => {
  assert.equal(gist('Rəhbər dedi: "sabah 10:30-da gəl" və 3000 manat haqqında danışdıq'), 'Rəhbər dedi: … və haqqında danışdıq');
});

test('gündəlik solur və unudulur, iş qalır; yada düşmək möhkəmləndirir', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'unutma-'));
  let clock = Date.now();
  const m = createMemory(dir, path.join(dir, 'yaddas'), { now: () => clock });
  try {
    await m.init();
    await m.remember('cmo', 'Rəhbər Novruz kampaniyası üçün slogan istədi', 'is');
    await m.remember('cmo', 'Mırmır yenə klaviaturamın üstündə yatdı', 'sosial');
    await m.remember('cmo', 'Qəhvə maşını xarab oldu, hamı çay içdi', 'sosial');
    let l = await m.list('cmo');
    assert.deepEqual(l.map(v => v.stage), ['is', 'aydın', 'aydın']);

    clock += 3 * DAY; // 3 gün sonra: gündəlik dumanlıdır
    l = await m.list('cmo');
    assert.deepEqual(l.map(v => v.stage), ['is', 'dumanlı', 'dumanlı']);
    assert.ok(l[1].shown.length <= l[1].text.length);

    await m.touch('cmo', [l[2]]); // qəhvə əhvalatı yada düşdü
    clock += 4 * DAY; // daha 4 gün
    l = await m.list('cmo');
    assert.equal(l[0].stage, 'is');
    assert.equal(l[0].shown, 'Rəhbər Novruz kampaniyası üçün slogan istədi', 'iş tam qalır');
    assert.equal(l[1].stage, 'unudulub', 'yada düşməyən unudulur');
    assert.notEqual(l[2].stage, 'unudulub', 'yada düşən qalır');

    assert.equal(await m.sweep(), 1);
    assert.equal((await m.vivid('cmo')).length, 2, 'unudulan promptda görünmür');
    clock += 30 * DAY;
    assert.equal(stageOf(l[0], null, clock), 'is');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('düşüncə və bilik qeydləri iş sinfidir (solmur)', () => {
  assert.equal(classify('dusunce', 'bu gün nə öyrəndim'), 'is');
  assert.equal(classify('bilik', 'Ümumiləşmiş bilik: ...'), 'is');
});

test('əhəmiyyət: növ çəkisi və bonuslar sıranı düzgün qurur', () => {
  const qayda = importanceOf('qayda', 'Rəhbər dedi: loqo böyük olsun');
  const heyet = importanceOf('heyet', 'Mən bu gün işə götürüldüm');
  const sohbet = importanceOf('sohbet', 'Rəhbər mənimlə danışdı: "hava necədir?" Mən dedim: yaxşı');
  const xeber = importanceOf('xeber', 'Aysel işini bitirdi');
  const sosial = importanceOf('sosial', 'Ulduzgram-da paylaşdım: səhər qəhvəsi');
  assert.ok(qayda > heyet && heyet > sohbet && sohbet > xeber && xeber > sosial, [qayda, heyet, sohbet, xeber, sosial].join());
  assert.ok(sohbet >= 5 && sohbet <= 6 && heyet >= 7 && heyet <= 8 && sosial >= 2 && xeber >= 3);
  // bonuslar
  const plain = importanceOf('is', 'Rəhbər mənə tapşırıq verdi');
  assert.ok(importanceOf('is', 'Rəhbər mənə tapşırıq verdi: büdcə 3000 manat, son tarix cümə') >= plain + 2);
  assert.ok(importanceOf('is', 'Rəhbər "X" işimi geri qaytardı.') >= plain + 2, 'Rəhbərin qiyməti');
  assert.ok(importanceOf('sohbet', 'Rəhbər mənimlə danışdı: "çox əsəbiyəm" Mən dedim: başa düşürəm') > sohbet);
  // həddlər
  for (const k of ['sosial', 'xeber', 'qayda', 'is', 'sohbet', 'nə-isə', undefined]) {
    const v = importanceOf(k, '3000 manat son tarix əla qəzəbli işimi geri qaytardı');
    assert.ok(Number.isInteger(v) && v >= 1 && v <= 10, `${k}: ${v}`);
  }
  assert.ok(importanceOf('sosial', '3000 manat son tarix əla qəzəbli') <= 4, 'sosial yüksək olmur');
  assert.equal(importanceOf('is', ''), 6);
});

test('əhval duyğusallığı: neytral 1, uc 1.6', () => {
  assert.equal(moodFactor(0.5), 1);
  assert.equal(moodFactor(0.7), 1);
  assert.equal(moodFactor(0.75), 1);
  assert.ok(moodFactor(0.9) > 1.2 && moodFactor(0.9) < 1.6);
  assert.ok(Math.abs(moodFactor(1) - 1.6) < 1e-9 && Math.abs(moodFactor(0) - 1.6) < 1e-9);
  assert.equal(moodFactor(undefined), 1);
  assert.equal(moodFactor('x'), 1);
  assert.ok(moodFactor(5) <= 1.6);
});

test('Jaccard: kiçik sözlər və durğu işarələri sayılmır', () => {
  assert.deepEqual([...tokens('Bu, a TEST-ib! ok')].sort(), ['test'].sort());
  assert.equal(jaccard('Novruz kampaniyası üçün slogan', 'novruz kampaniyası üçün SLOGAN!'), 1);
  assert.equal(jaccard('alma armud', 'qarpız yemiş'), 0);
  assert.equal(jaccard('', ''), 0);
  const j = jaccard('alma armud nar heyva', 'alma armud nar gilas');
  assert.ok(Math.abs(j - 0.6) < 1e-9);
});
