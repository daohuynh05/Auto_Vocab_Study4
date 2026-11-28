import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextReviewAt,
  formatPartsLabel,
  isAttemptDue,
  normalizeParts,
  summarizeTestAttempts,
} from '../src/shared/exam-storage.js';

test('normalizeParts and formatPartsLabel distinguish Full, single Part, and multi Parts', () => {
  assert.deepEqual(normalizeParts('full', []), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(formatPartsLabel('full', []), 'Full Test');
  assert.equal(formatPartsLabel('parts', [5]), 'Part 5');
  assert.equal(formatPartsLabel('parts', [3, 1, 2, 2]), 'Part 1, 2, 3');
  assert.equal(formatPartsLabel('parts', [1, 2, 3, 4, 5, 6, 7]), 'Full Test');
});

test('summarizeTestAttempts groups Full Test and Parts counts clearly', () => {
  const summary = summarizeTestAttempts([
    { mode: 'full', parts: [1, 2, 3, 4, 5, 6, 7] },
    { mode: 'parts', parts: [5] },
    { mode: 'parts', parts: [1, 2, 3] },
    { mode: 'parts', parts: [5] },
  ]);
  assert.equal(summary.total, 4);
  assert.equal(summary.fullCount, 1);
  assert.deepEqual(summary.chips, ['1 Full', '2× Part 5', '1× Part 1, 2, 3']);
});

test('computeNextReviewAt follows 1 -> 3 -> 7 -> 14 day Spaced Repetition schedule', () => {
  const base = 1700000000000;
  const day = 24 * 60 * 60 * 1000;
  assert.equal(computeNextReviewAt(0, base), base + 1 * day);
  assert.equal(computeNextReviewAt(1, base), base + 3 * day);
  assert.equal(computeNextReviewAt(2, base), base + 7 * day);
  assert.equal(computeNextReviewAt(3, base), base + 14 * day);
  assert.equal(computeNextReviewAt(4, base), null);
});

test('isAttemptDue checks mastered and nextReviewAt accurately', () => {
  const now = 1700000000000;
  assert.equal(isAttemptDue({ mastered: false, nextReviewAt: now - 1000 }, now), true);
  assert.equal(isAttemptDue({ mastered: false, nextReviewAt: now + 5000 }, now), false);
  assert.equal(isAttemptDue({ mastered: true, nextReviewAt: now - 1000 }, now), false);
});
