import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { careerSignal, createCareerMarket, skillPassport } from '../market-career.mjs';

const DAY = 86_400_000;
const at = Date.UTC(2026, 11, 3, 10);

test('uzun müddət qiymət almayan işlər və təkrarlanan iradlar axtarış siqnalı yaradır', () => {
  const outputs = [3, 4, 5].map(days => ({ at: at - days * DAY, reviewed: false }));
  const context = { at, outputs, reviews: [], strain: 0.2, strainLimit: 1 };
  assert.equal(careerSignal(context), 'unreviewed');
  assert.equal(careerSignal({ ...context, acknowledgedAt: at - 4 * DAY }), null);
  assert.equal(careerSignal({ ...context, outputs: outputs.slice(1) }), null);
  const reviews = [3, 1].map(days => ({ at: at - days * DAY, verdict: 'redo' }));
  assert.equal(careerSignal({ ...context, reviews, outputs: [] }), 'returns');
  assert.equal(careerSignal({ ...context, reviews: [...reviews, { at: at - 2 * DAY, verdict: 'ok' }], outputs: [] }), null);
  assert.equal(careerSignal({ ...context, reviews: [], outputs: [], strain: 1 }), 'strain');
});

test('bazar uyğun işə müraciəti seçir və yalnız təhlükəsiz pasportu ixrac edir', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'kar-market-'));
  const file = path.join(dir, 'market.json');
  try {
    const passport = skillPassport({ area: 'creative', verifiedSkillPoints: 4, acceptedRecent: 7,
      baseSkills: ['Figma'], skills: [{ name: 'Məxfi müştəri 123 token=XYZ foto montaj', verifiedXp: 5, summary: 'Private work' },
        { name: 'SEO', verifiedXp: 0 }, { name: 'Daxili Yol', verifiedXp: 2 }] });
    assert.deepEqual(passport, {
      version: 1, department: 'creative', capabilities: [
        { id: 'design', level: 1, verified: false }, { id: 'video', level: 3, verified: true },
      ], verifiedSkillPoints: 4, approvedWorkLast30Days: 7, simulated: true,
    });
    const getAgent = id => id === 'one' ? { available: true, name: 'Bir', role: 'Dizayner', area: 'creative', monthlyAzn: 1300, passport } : null;
    const market = createCareerMarket({ file, getAgent, now: () => at });
    await market.init();
    const signal = { outputs: [], reviews: [], strain: 1.2, strainLimit: 1 };
    assert.deepEqual(await Promise.all([market.consider('one', signal), market.consider('one', signal)]), [true, false]);
    await market.update({ action: 'create', title: 'Aşağı təklif', area: 'creative', monthlyAzn: 1000 });
    await market.update({ action: 'create', title: 'Başqa şöbə', area: 'perf', monthlyAzn: 1600 });
    assert.deepEqual(market.view().applications, []);
    await market.update({ action: 'create', title: 'Doğru vakansiya', area: 'creative', monthlyAzn: 1600, licenseAzn: 2500 });
    const { vacancyId } = market.view().applications[0];
    const wrong = market.view().vacancies.find(row => row.id !== vacancyId);
    await assert.rejects(market.update({ action: 'settle', agentId: 'one', vacancyId: wrong.id }), { code: 409 });
    const same = { action: 'settle', agentId: 'one', vacancyId };
    await Promise.all([market.update(same), market.update(same)]);
    const { deals } = market.view();
    assert.equal(deals.length, 1);
    assert.equal(deals[0].licenseAzn, 2500);
    assert.equal(deals[0].simulated, true);
    assert.equal(market.view().seekers.length, 0);
    assert.deepEqual(market.passport(deals[0].id), passport);
    assert.equal(await market.consider('one', signal), false, 'dərhal daha bir axtarış açılmır');
    const restarted = createCareerMarket({ file, getAgent, now: () => at });
    await restarted.init();
    assert.deepEqual(restarted.view(), market.view());
    assert.deepEqual(restarted.passport(deals[0].id), passport);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
