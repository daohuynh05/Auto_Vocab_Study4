import { DEFAULT_SETTINGS, STORAGE_KEYS } from './constants.js';
import { normalizeCacheKey, sanitizeText } from './text-utils.js';

let historyWriteQueue = Promise.resolve();

function enqueueHistoryWrite(task) {
  const next = historyWriteQueue.then(task, task);
  historyWriteQueue = next.catch(() => {});
  return next;
}

export async function getSettings() {
  const data = await chrome.storage.sync.get(STORAGE_KEYS.SETTINGS);
  const saved = data[STORAGE_KEYS.SETTINGS] || {};
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    disabledDomains: Array.isArray(saved.disabledDomains)
      ? saved.disabledDomains
      : [...DEFAULT_SETTINGS.disabledDomains],
  };
}

export async function saveSettings(partial) {
  const current = await getSettings();
  const merged = { ...current, ...partial };
  await chrome.storage.sync.set({ [STORAGE_KEYS.SETTINGS]: merged });
  return merged;
}

export async function getHistory() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.HISTORY);
  const list = data[STORAGE_KEYS.HISTORY];
  return Array.isArray(list) ? list : [];
}

function normalizeHistoryItem(entry, existing = null) {
  const now = Date.now();
  return {
    id: existing?.id || normalizeCacheKey(entry.word) || `${now}`,
    word: sanitizeText(entry.word || existing?.word || ''),
    phonetic: sanitizeText(entry.phonetic ?? existing?.phonetic ?? ''),
    pos: Array.isArray(entry.pos)
      ? entry.pos.filter(Boolean)
      : (typeof entry.pos === 'string' && entry.pos.trim()
        ? entry.pos.split(',').map((s) => s.trim()).filter(Boolean)
        : (existing?.pos || [])),
    definitions: Array.isArray(entry.definitions)
      ? entry.definitions.map(sanitizeText).filter(Boolean)
      : (typeof entry.definitions === 'string'
        ? entry.definitions.split(/[\n;]+/).map(sanitizeText).filter(Boolean)
        : (existing?.definitions || [])),
    examples: Array.isArray(entry.examples)
      ? entry.examples.slice(0, 10)
      : (existing?.examples || []),
    note: sanitizeText(entry.note ?? existing?.note ?? ''),
    source: entry.source || existing?.source || 'vdict',
    starred: Boolean(entry.starred ?? existing?.starred ?? false),
    syncedToStudy4:
      entry.syncedToStudy4 !== undefined
        ? Boolean(entry.syncedToStudy4)
        : Boolean(existing?.syncedToStudy4 ?? false),
    study4ListName: sanitizeText(entry.study4ListName ?? existing?.study4ListName ?? ''),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
}

export function upsertHistoryItem(entry) {
  return enqueueHistoryWrite(async () => {
    const key = normalizeCacheKey(entry?.word || '');
    if (!key) return null;

    const list = await getHistory();
    const idx = list.findIndex((item) => normalizeCacheKey(item.word) === key);
    const existing = idx >= 0 ? list[idx] : null;
    const normalized = normalizeHistoryItem(entry, existing);

    if (idx >= 0) {
      list.splice(idx, 1);
    }
    list.unshift(normalized);

    const capped = list.slice(0, 2000);
    await chrome.storage.local.set({ [STORAGE_KEYS.HISTORY]: capped });
    return normalized;
  });
}

export function updateHistoryItem(idOrWord, patch = {}) {
  return enqueueHistoryWrite(async () => {
    const target = normalizeCacheKey(idOrWord);
    const list = await getHistory();
    const idx = list.findIndex(
      (item) => item.id === idOrWord || normalizeCacheKey(item.word) === target
    );
    if (idx < 0) return null;
    const updated = normalizeHistoryItem({ ...list[idx], ...patch }, list[idx]);
    list[idx] = updated;
    await chrome.storage.local.set({ [STORAGE_KEYS.HISTORY]: list });
    return updated;
  });
}

export function deleteHistoryItem(wordOrId) {
  return enqueueHistoryWrite(async () => {
    const target = normalizeCacheKey(wordOrId);
    const list = await getHistory();
    const filtered = list.filter(
      (item) => item.id !== wordOrId && normalizeCacheKey(item.word) !== target
    );
    await chrome.storage.local.set({ [STORAGE_KEYS.HISTORY]: filtered });
    return filtered;
  });
}

export function clearHistory() {
  return enqueueHistoryWrite(async () => {
    await chrome.storage.local.set({ [STORAGE_KEYS.HISTORY]: [] });
    return [];
  });
}

export function importHistoryItems(items) {
  return enqueueHistoryWrite(async () => {
    if (!Array.isArray(items)) return { imported: 0, total: 0 };
    const existingList = await getHistory();
    const map = new Map();

    for (const item of existingList) {
      const k = normalizeCacheKey(item.word);
      if (k) map.set(k, item);
    }

    let imported = 0;
    for (const raw of items) {
      const k = normalizeCacheKey(raw?.word || '');
      if (!k) continue;
      const merged = normalizeHistoryItem(raw, map.get(k) || null);
      map.set(k, merged);
      imported += 1;
    }

    const result = Array.from(map.values())
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 2000);

    await chrome.storage.local.set({ [STORAGE_KEYS.HISTORY]: result });
    return { imported, total: result.length };
  });
}

export async function setStudy4Draft(draft) {
  const payload = { ...draft, savedAt: Date.now() };
  await chrome.storage.local.set({ [STORAGE_KEYS.STUDY4_DRAFT]: payload });
  return payload;
}

export async function getStudy4Draft() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.STUDY4_DRAFT);
  return data[STORAGE_KEYS.STUDY4_DRAFT] || null;
}

export async function clearStudy4Draft() {
  await chrome.storage.local.remove(STORAGE_KEYS.STUDY4_DRAFT);
}

export async function getGeminiApiKey() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.SECRETS);
  return sanitizeText(data[STORAGE_KEYS.SECRETS]?.geminiApiKey || '');
}

export async function saveGeminiApiKey(apiKey) {
  const clean = sanitizeText(apiKey || '');
  const data = await chrome.storage.local.get(STORAGE_KEYS.SECRETS);
  const next = { ...(data[STORAGE_KEYS.SECRETS] || {}), geminiApiKey: clean };
  await chrome.storage.local.set({ [STORAGE_KEYS.SECRETS]: next });
  return clean;
}
