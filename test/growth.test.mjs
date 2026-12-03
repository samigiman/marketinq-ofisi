import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compensationFor, growthFor, learnSkill, marketCompensation, practiceSkill, skillView, sourceUrl } from '../growth.mjs';

test('demo exercises and older records have no simulated salary bonus', () => {
  const agent = { id: 'copy', dept: 'content', skills: ['Mətn'] };
  const skills = [{ name: 'SEO', xp: 14 }];
  const base = compensationFor(agent, skills);
  learnSkill(skills, { name: 'SEO', summary: 'Demo', origin: 'demo' });
  assert.equal(skillView(skills[0]).origin, 'legacy');
  assert.equal(skillView(skills[0]).verifiedXp, 0);
  assert.deepEqual(compensationFor(agent, skills), base);
  assert.equal(base.monthlyAzn, 1050);
});

test('manager lessons retain attribution, deduplicate normalized text and survive demo practice', () => {
  const skills = [];
  const lesson = { name: 'GA4 analizi', summary: 'Ödənişli trafiki ayrıca yoxla.', origin: 'manual', reference: 'Daxili bələdçi' };
  assert.equal(learnSkill(skills, lesson).changed, true);
  assert.equal(learnSkill(skills, { ...lesson, name: 'ga4  ANALİZİ', summary: ' ödənişli   trafiki ayrıca yoxla. ' }).changed, false);
  assert.equal(skillView(skills[0]).verifiedXp, 2);
  learnSkill(skills, { name: lesson.name, summary: 'Demo', origin: 'demo' });
  assert.equal(skills[0].summary, lesson.summary);
  assert.equal(skills[0].origin, 'manual');
  assert.equal(skills[0].lessons[0].reference, 'Daxili bələdçi');
  assert.equal(skillView(skills[0]).verifiedXp, 2);
  practiceSkill(skills, 'GA4 analizi hazırla', { verified: true });
  practiceSkill(skills, 'AGA4 analizi hazırla', { verified: true });
  assert.equal(skillView(skills[0]).verifiedXp, 3);
});

test('simulated salary uses four verified levels and deduplicates recent eligible approvals', () => {
  const agent = { id: 'copy', dept: 'content' };
  const at = Date.UTC(2026, 11, 3), day = 86400000;
  const ratings = [
    { file: 'ok', verdict: 'ok', at: at - day },
    { file: 'ok', verdict: 'ok', at: at - day },
    { file: 'old', verdict: 'ok', at: at - 30 * day },
    { file: 'demo', verdict: 'ok', at },
    { file: 'redo', verdict: 'redo', at },
    { file: 'future', verdict: 'ok', at: at + day },
  ];
  const skills = Array.from({ length: 5 }, (_, i) => ({ name: String(i), verifiedXp: 14 }));
  const pay = compensationFor(agent, skills, ratings, { at, verifiedWork: file => file !== 'demo' });
  assert.equal(pay.verifiedSkillPoints, 20);
  assert.equal(pay.skillAzn, 315);
  assert.equal(pay.acceptedRecent, 1);
  assert.equal(pay.contributionAzn, 35);
  assert.equal(pay.monthlyAzn, 1400);
  assert.equal(pay.version, 1);
  const growth = growthFor(agent, { vibe: 'Maraqla öyrənir', goal: 'Güclü komanda' }, skills, 10, pay);
  assert.equal(growth.stage, 'mentor');
  assert.equal(growth.goal, 'Güclü komanda');
  assert.equal(growth.learned, 5);
});

test('market estimates support legacy listings without exposing private lessons', () => {
  const roster = [{ id: 'copy', dept: 'content', role: 'Kopirayter' }];
  const cv = { role: 'Kopirayter', dept: 'content' };
  const base = marketCompensation(cv, roster);
  const published = marketCompensation({ ...cv, stats: { verifiedSkillPoints: 4, acceptedRecent: 2 } }, roster);
  assert.equal(base.basis, 'role');
  assert.equal(published.basis, 'published');
  assert.equal(published.monthlyAzn - base.monthlyAzn, 190);
  assert.equal(sourceUrl('https://example.com/lesson/?token=abc#reference'), 'https://example.com/lesson/');
  assert.equal(sourceUrl('https://user:password@example.com/lesson'), null);
  assert.equal(sourceUrl('file:///secret'), null);
});
