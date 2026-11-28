import { STORAGE_KEYS } from './constants.js';
import { sanitizeText } from './text-utils.js';

const REVIEW_INTERVAL_DAYS = Object.freeze([1, 3, 7, 14]);
const DAY_MS = 24 * 60 * 60 * 1000;

let examWriteQueue = Promise.resolve();

function enqueueExamWrite(task) {
  const next = examWriteQueue.then(task, task);
  examWriteQueue = next.catch(() => {});
  return next;
}

export function normalizeParts(mode, parts) {
  if (mode === 'full') return [1, 2, 3, 4, 5, 6, 7];
  if (!Array.isArray(parts)) return [];
  const unique = Array.from(
    new Set(
      parts
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)
    )
  ).sort((a, b) => a - b);
  return unique;
}

export function formatPartsLabel(mode, parts) {
  const clean = normalizeParts(mode, parts);
  if (mode === 'full' || clean.length === 7) return 'Full Test';
  if (clean.length === 0) return 'Luyện tập';
  return `Part ${clean.join(', ')}`;
}

export function computeNextReviewAt(reviewStage, fromTimestamp = Date.now()) {
  const idx = Math.max(0, Number(reviewStage) || 0);
  if (idx >= REVIEW_INTERVAL_DAYS.length) return null; // Mastered
  return fromTimestamp + REVIEW_INTERVAL_DAYS[idx] * DAY_MS;
}

export function isAttemptDue(attempt, now = Date.now()) {
  if (!attempt || attempt.mastered) return false;
  if (!attempt.nextReviewAt) return false;
  return attempt.nextReviewAt <= now;
}

export function summarizeTestAttempts(attempts = []) {
  let fullCount = 0;
  const partMap = new Map();

  for (const att of attempts) {
    const label = formatPartsLabel(att.mode, att.parts);
    if (label === 'Full Test') {
      fullCount += 1;
    } else {
      partMap.set(label, (partMap.get(label) || 0) + 1);
    }
  }

  const chips = [];
  if (fullCount > 0) chips.push(`${fullCount} Full`);
  for (const [label, count] of partMap.entries()) {
    chips.push(`${count}× ${label}`);
  }
  return { total: attempts.length, fullCount, chips };
}

export async function getExamLogs() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.EXAM_LOGS);
  return Array.isArray(data[STORAGE_KEYS.EXAM_LOGS]) ? data[STORAGE_KEYS.EXAM_LOGS] : [];
}

export function upsertExamAttempt(payload = {}) {
  return enqueueExamWrite(async () => {
    const testKey = sanitizeText(payload.testKey || '');
    const resultUrl = sanitizeText(payload.resultUrl || '');
    if (!testKey || !resultUrl) return null;

    const now = Date.now();
    const logs = await getExamLogs();
    let testIdx = logs.findIndex((t) => t.testKey === testKey);
    let testObj = testIdx >= 0 ? logs[testIdx] : null;

    if (!testObj) {
      testObj = {
        testKey,
        testTitle: sanitizeText(payload.testTitle || testKey),
        attempts: [],
        updatedAt: now,
      };
    } else if (payload.testTitle) {
      testObj.testTitle = sanitizeText(payload.testTitle);
    }

    const resultId = sanitizeText(payload.resultId || resultUrl);
    const attIdx = testObj.attempts.findIndex(
      (a) => a.resultId === resultId || a.resultUrl === resultUrl
    );
    const existing = attIdx >= 0 ? testObj.attempts[attIdx] : null;

    const mode = payload.mode === 'full' || (Array.isArray(payload.parts) && payload.parts.length === 7)
      ? 'full'
      : (payload.mode || existing?.mode || 'parts');
    const parts = normalizeParts(mode, payload.parts ?? existing?.parts ?? []);
    const reviewStage = existing?.reviewStage ?? 0;

    const normalizedAttempt = {
      resultId,
      resultUrl,
      mode: parts.length === 7 ? 'full' : mode,
      parts,
      partsLabel: formatPartsLabel(parts.length === 7 ? 'full' : mode, parts),
      score: sanitizeText(payload.score ?? existing?.score ?? ''),
      note: typeof payload.note === 'string' ? payload.note.trim() : (existing?.note || ''),
      reviewStage,
      mastered: Boolean(existing?.mastered ?? false),
      nextReviewAt: existing ? existing.nextReviewAt : computeNextReviewAt(0, now),
      lastReviewedAt: existing?.lastReviewedAt || null,
      savedAt: existing?.savedAt || now,
      updatedAt: now,
    };

    if (attIdx >= 0) {
      testObj.attempts[attIdx] = normalizedAttempt;
    } else {
      testObj.attempts.unshift(normalizedAttempt);
    }
    testObj.updatedAt = now;

    if (testIdx >= 0) logs.splice(testIdx, 1);
    logs.unshift(testObj);

    const capped = logs.slice(0, 300);
    await chrome.storage.local.set({ [STORAGE_KEYS.EXAM_LOGS]: capped });
    return { test: testObj, attempt: normalizedAttempt };
  });
}

export function markAttemptReviewed(testKey, resultId, { resetToTomorrow = false } = {}) {
  return enqueueExamWrite(async () => {
    const logs = await getExamLogs();
    const testObj = logs.find((t) => t.testKey === testKey);
    if (!testObj) return null;

    const att = testObj.attempts.find((a) => a.resultId === resultId || a.resultUrl === resultId);
    if (!att) return null;

    const now = Date.now();
    if (resetToTomorrow) {
      att.reviewStage = 0;
      att.mastered = false;
      att.nextReviewAt = computeNextReviewAt(0, now);
    } else {
      const nextStage = (att.reviewStage || 0) + 1;
      att.reviewStage = nextStage;
      att.lastReviewedAt = now;
      const nextAt = computeNextReviewAt(nextStage, now);
      att.nextReviewAt = nextAt;
      att.mastered = nextAt === null;
    }
    att.updatedAt = now;
    testObj.updatedAt = now;

    await chrome.storage.local.set({ [STORAGE_KEYS.EXAM_LOGS]: logs });
    return att;
  });
}

export function deleteExamAttempt(testKey, resultId) {
  return enqueueExamWrite(async () => {
    const logs = await getExamLogs();
    const nextLogs = [];
    for (const testObj of logs) {
      if (testObj.testKey !== testKey) {
        nextLogs.push(testObj);
        continue;
      }
      const remaining = testObj.attempts.filter(
        (a) => a.resultId !== resultId && a.resultUrl !== resultId
      );
      if (remaining.length > 0) {
        nextLogs.push({ ...testObj, attempts: remaining });
      }
    }
    await chrome.storage.local.set({ [STORAGE_KEYS.EXAM_LOGS]: nextLogs });
    return nextLogs;
  });
}

export function importExamLogs(items) {
  return enqueueExamWrite(async () => {
    if (!Array.isArray(items)) return { imported: 0, total: 0 };
    const existing = await getExamLogs();
    const map = new Map(existing.map((t) => [t.testKey, t]));

    let imported = 0;
    for (const rawTest of items) {
      if (!rawTest?.testKey || !Array.isArray(rawTest.attempts)) continue;
      const current = map.get(rawTest.testKey) || {
        testKey: rawTest.testKey,
        testTitle: sanitizeText(rawTest.testTitle || rawTest.testKey),
        attempts: [],
        updatedAt: rawTest.updatedAt || Date.now(),
      };
      const attMap = new Map(current.attempts.map((a) => [a.resultId, a]));
      for (const att of rawTest.attempts) {
        if (!att?.resultId || !att?.resultUrl) continue;
        attMap.set(att.resultId, att);
        imported += 1;
      }
      current.attempts = Array.from(attMap.values()).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
      map.set(current.testKey, current);
    }

    const result = Array.from(map.values())
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 300);
    await chrome.storage.local.set({ [STORAGE_KEYS.EXAM_LOGS]: result });
    return { imported, total: result.length };
  });
}

export async function getDueExamAttempts(now = Date.now()) {
  const logs = await getExamLogs();
  const due = [];
  for (const test of logs) {
    for (const att of test.attempts || []) {
      if (isAttemptDue(att, now)) {
        due.push({ testKey: test.testKey, testTitle: test.testTitle, attempt: att });
      }
    }
  }
  return due.sort((a, b) => (a.attempt.nextReviewAt || 0) - (b.attempt.nextReviewAt || 0));
}
