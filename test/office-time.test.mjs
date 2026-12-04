import assert from 'node:assert/strict';
import { test } from 'node:test';
import { officeTimeAt } from '../public/js/office-time.js';

const time = value => Date.parse(value);

test('Bakı vaxtı saatı, dəqiqəni və saniyəni saxlayır', () => {
  assert.deepEqual(officeTimeAt(time('2026-12-03T20:00:30Z')), { minute: 0.5, shift: 'after-hours' });
  assert.deepEqual(officeTimeAt(time('2026-12-03T05:15:00Z')), { minute: 555, shift: 'day' });
});

test('gecə növbəsi gün sonu və həftəsonunda yalnız aktivdirsə göstərilir', () => {
  const evening = time('2026-12-03T15:00:00Z');
  assert.equal(officeTimeAt(evening - 1).shift, 'day');
  assert.equal(officeTimeAt(evening).shift, 'after-hours');
  assert.equal(officeTimeAt(evening, true).shift, 'overnight');
  assert.equal(officeTimeAt(time('2026-12-05T07:00:00Z')).shift, 'after-hours');
  assert.equal(officeTimeAt(time('2026-12-05T07:00:00Z'), true).shift, 'overnight');
});
