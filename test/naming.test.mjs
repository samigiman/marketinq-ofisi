// Adlar: ahəng qanunu ilə şəkilçi, mətndə şəkilçili əvəzləmə, ayarların tətbiqi və yoxlanması.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { az, renameIn, applySetup, validateSetup } from '../public/naming.js';

test('ahəng: hallar adın son saitinə və son hərfinə görə qurulur', () => {
  const cases = [
    ['Murad', 'gen', 'Muradın'], ['Elvin', 'gen', 'Elvinin'], ['Leyla', 'gen', 'Leylanın'], ['Günay', 'gen', 'Günayın'], ['Tural', 'gen', 'Turalın'],
    ['Elvin', 'dat', 'Elvinə'], ['Murad', 'dat', 'Murada'], ['Leyla', 'dat', 'Leylaya'], ['Səbinə', 'dat', 'Səbinəyə'],
    ['Leyla', 'com', 'Leylayla'], ['Murad', 'com', 'Muradla'], ['Elvin', 'com', 'Elvinlə'],
    ['Tural', 'abl', 'Turaldan'], ['Nigar', 'loc', 'Nigarda'], ['Rəşid', 'loc', 'Rəşiddə'], ['Ayşət', 'loc', 'Ayşətdə'],
    ['Günay', 'acc', 'Günayı'], ['Leyla', 'acc', 'Leylanı'], ['Oruc', 'acc', 'Orucu'], ['Kamran', 'cop', 'Kamrandır'],
    ['Kamal', 'san', 'Kamalsan'], ['Elvin', 'san', 'Elvinsən'], ['Ülkər', 'san', 'Ülkərsən'],
  ];
  for (const [n, h, want] of cases) assert.equal(az(n, h), want, `${n} ${h}`);
  assert.equal(az('Rəşad', 'loc'), 'Rəşadda');
  assert.equal(az('Səfərbəy', 'abl'), 'Səfərbəydən');
  assert.equal(az('Tələt', 'abl'), 'Tələtdən');
});

test('renameIn: ad şəkilçisi ilə birlikdə dəyişir, ahəng yeni ada uyğunlaşır, başqa sözlərə toxunmur', () => {
  assert.equal(renameIn('Murad onun cütlüyüdür. Muradla işləyir, Muradın fikri, Murada dedi.', 'Murad', 'Səbinə'),
    'Səbinə onun cütlüyüdür. Səbinəylə işləyir, Səbinənin fikri, Səbinəyə dedi.');
  assert.equal(renameIn('Elvinə və Elvinlə danışdı', 'Elvin', 'Tural'), 'Turala və Turalla danışdı');
  assert.equal(renameIn('Leyla-nın postu', 'Leyla', 'Kamran'), 'Kamran-ın postu', 'defisli yazılış saxlanılır');
  assert.equal(renameIn('Muradov və Muradxan', 'Murad', 'Kamal'), 'Kamalov və Kamalxan', 'tanınmayan şəkilçi olduğu kimi qalır');
  assert.equal(renameIn('SuperMurad', 'Murad', 'Kamal'), 'SuperMurad', 'sözün ortasında dəyişmir');
  assert.equal(renameIn('Ulduz Marketinqi Rəhbər açıb', 'Ulduz Marketinq', 'Nar Media'), 'Nar Medianı Rəhbər açıb');
});

test('applySetup: ofis, Rəhbər, işçi adları hər yerdə dəyişir, zəncirvari əvəzləmə olmur, ikinci tətbiq əsasdan başlayır', () => {
  const TEAM = [{ id: 'a', name: 'Murad', role: 'Kopirayter' }, { id: 'b', name: 'Elvin', role: 'CMO' }];
  const WORLD = { company: 'Ulduz Marketinq', boss: 'Rəhbər', story: ['Ulduz Marketinqi Rəhbər açıb. Murad və Elvin gəldi.'] };
  const PERSONAS = { a: { ties: 'Elvinlə dartışır, Rəhbərə hörmət edir.' }, b: { ties: 'Muradın dostudur.' } };
  // ad dəyişimi: Murad → Elvin, Elvin → Murad (zəncir olmamalıdır)
  applySetup({ company: 'Nar Media', boss: 'Samiq', staff: { a: { name: 'Elvin', gender: 'f' }, b: { name: 'Murad', role: 'Direktor' } } }, { TEAM, WORLD, PERSONAS });
  assert.equal(TEAM[0].name, 'Elvin'); assert.equal(TEAM[1].name, 'Murad');
  assert.equal(TEAM[0].gender, 'f'); assert.equal(TEAM[1].role, 'Direktor');
  assert.equal(WORLD.company, 'Nar Media'); assert.equal(WORLD.boss, 'Samiq');
  assert.equal(WORLD.story[0], 'Nar Medianı Samiq açıb. Elvin və Murad gəldi.');
  assert.equal(PERSONAS.a.ties, 'Muradla dartışır, Samiqə hörmət edir.');
  assert.equal(PERSONAS.b.ties, 'Elvinin dostudur.');
  // ikinci tətbiq: ayarlar sıfırlanıb yenidən qurulur (köhnə dəyişiklik qalmır)
  applySetup({ staff: { a: { name: 'Kamal' } } }, { TEAM, WORLD, PERSONAS });
  assert.equal(TEAM[0].name, 'Kamal'); assert.equal(TEAM[1].name, 'Elvin');
  assert.equal(WORLD.company, 'Ulduz Marketinq'); assert.equal(WORLD.boss, 'Rəhbər');
  assert.equal(PERSONAS.b.ties, 'Kamalın dostudur.');
  assert.equal(TEAM[0].gender, null);
});

test('validateSetup: yalnız düzgün adlar, tanınan işçilər və provayderlər keçir, təkrar ad rədd olunur', () => {
  const team = [{ id: 'a', name: 'Murad' }, { id: 'b', name: 'Elvin' }];
  const ok = validateSetup({ company: ' Nar  Media ', boss: 'Samiq', lang: 'en', staff: { a: { name: 'Kamal', gender: 'm', role: 'Kopirayter' } },
    providers: { assign: { a: 'codex', b: 'auto' }, models: { codex: 'gpt-5' }, order: ['codex', 'claude'] } }, team);
  assert.ok(ok.ok, JSON.stringify(ok.errors));
  assert.equal(ok.config.company, 'Nar Media');
  assert.equal(ok.config.lang, 'en');
  assert.deepEqual(ok.config.providers.assign, { a: 'codex' });
  assert.deepEqual(ok.config.providers.order, ['codex', 'claude', 'gemini']);
  for (const bad of [
    { company: '<script>x</script>' }, { boss: '1234' }, { staff: { z: { name: 'X' } } }, { staff: { a: { name: 'Elvin' } } },
    { staff: { a: { name: 'A'.repeat(30) } } }, { providers: { models: { claude: 'sonnet; rm -rf' } } },
  ]) assert.equal(validateSetup(bad, team).ok, false, JSON.stringify(bad));
  assert.deepEqual(validateSetup({ providers: { assign: { a: 'mistral' } } }, team).config.providers.assign, {}, 'tanınmayan provayder atılır');
  assert.equal(validateSetup({}, team).config.providers.strategy, 'priority', 'ilkin: üstünlük sırası');
  assert.equal(validateSetup({ providers: { strategy: 'spread' } }, team).config.providers.strategy, 'spread');
  assert.equal(validateSetup({ providers: { strategy: 'random' } }, team).config.providers.strategy, 'priority');
});

test('təklif mətni sözün ortasında kəsilmir', async () => {
  const { clip280 } = await import('../initiative.mjs');
  const long = 'Leylanın postunu reels-ə çevirək. ' + 'Statistika düşəndə ilk saatın nəticəsinə görə həm saatı, həm hekştəqləri yenidən baxaq '.repeat(4);
  const c = clip280(long);
  assert.ok(c.length <= 281);
  assert.ok(/[.!?…]$/.test(c), c);
  assert.ok(!/ baxa$/.test(c.replace('…', '')), 'kəsik sözün ortasında deyil');
  assert.equal(clip280('Qısa təklif.'), 'Qısa təklif.');
  const noStop = 'söz '.repeat(100).trim();
  assert.ok(clip280(noStop).endsWith('söz…'));
});
