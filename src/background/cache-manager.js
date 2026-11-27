import { CACHE_LIMITS, STORAGE_KEYS } from '../shared/constants.js';
import { normalizeCacheKey } from '../shared/text-utils.js';

let writesSinceCleanup = 0;

function hasSessionStorage() {
  return Boolean(chrome?.storage?.session);
}

function getCacheStorageKey(normalizedWord) {
  return `${STORAGE_KEYS.CACHE_PREFIX}${normalizedWord}`;
}

export async function getCachedEntry(word) {
  const key = normalizeCacheKey(word);
  if (!key) return null;

  const storageKey = getCacheStorageKey(key);
  const now = Date.now();

  // L2: RAM-backed chrome.storage.session
  if (hasSessionStorage()) {
    try {
      const sessionData = await chrome.storage.session.get(storageKey);
      const record = sessionData[storageKey];
      if (record && record.expiresAt > now) {
        return { ...record.entry, fromCache: 'L2' };
      }
    } catch {
      // Ignore session storage errors and fall through to L3
    }
  }

  // L3: Persistent per-key chrome.storage.local
  const localData = await chrome.storage.local.get(storageKey);
  const record = localData[storageKey];
  if (!record) return null;

  if (record.expiresAt <= now) {
    chrome.storage.local.remove(storageKey).catch(() => {});
    return null;
  }

  // Promote to L2 asynchronously (non-blocking)
  if (hasSessionStorage()) {
    chrome.storage.session.set({ [storageKey]: record }).catch(() => {});
  }

  return { ...record.entry, fromCache: 'L3' };
}

export async function setCachedEntry(word, entry, ttlDays = 7) {
  const key = normalizeCacheKey(word);
  if (!key || !entry) return;

  const now = Date.now();
  const ttlMs = Math.max(1, Number(ttlDays) || 7) * 24 * 60 * 60 * 1000;
  const record = {
    entry,
    expiresAt: now + ttlMs,
    lastAccessed: now,
  };
  const storageKey = getCacheStorageKey(key);

  if (hasSessionStorage()) {
    chrome.storage.session.set({ [storageKey]: record }).catch(() => {});
  }

  await chrome.storage.local.set({ [storageKey]: record });

  // Update lightweight index asynchronously
  const indexData = await chrome.storage.local.get(STORAGE_KEYS.CACHE_INDEX);
  const index = indexData[STORAGE_KEYS.CACHE_INDEX] || {};
  index[key] = { expiresAt: record.expiresAt, lastAccessed: now };
  await chrome.storage.local.set({ [STORAGE_KEYS.CACHE_INDEX]: index });

  writesSinceCleanup += 1;
  if (writesSinceCleanup >= CACHE_LIMITS.CLEANUP_WRITE_THRESHOLD) {
    writesSinceCleanup = 0;
    cleanupCache().catch(() => {});
  }
}

export async function cleanupCache() {
  const now = Date.now();
  const indexData = await chrome.storage.local.get(STORAGE_KEYS.CACHE_INDEX);
  const index = indexData[STORAGE_KEYS.CACHE_INDEX] || {};
  const entries = Object.entries(index);
  if (entries.length === 0) return { removed: 0, remaining: 0 };

  const keysToRemove = [];
  const validEntries = [];

  for (const [wordKey, meta] of entries) {
    if (!meta || meta.expiresAt <= now) {
      keysToRemove.push(wordKey);
    } else {
      validEntries.push([wordKey, meta]);
    }
  }

  // Enforce LRU max entries
  if (validEntries.length > CACHE_LIMITS.L3_MAX_ENTRIES) {
    validEntries.sort((a, b) => (a[1].lastAccessed || 0) - (b[1].lastAccessed || 0));
    const overflow = validEntries.length - CACHE_LIMITS.L3_MAX_ENTRIES;
    for (let i = 0; i < overflow; i += 1) {
      keysToRemove.push(validEntries[i][0]);
    }
  }

  if (keysToRemove.length > 0) {
    const storageKeys = keysToRemove.map(getCacheStorageKey);
    await chrome.storage.local.remove(storageKeys);
    if (hasSessionStorage()) {
      chrome.storage.session.remove(storageKeys).catch(() => {});
    }
    for (const k of keysToRemove) {
      delete index[k];
    }
    await chrome.storage.local.set({ [STORAGE_KEYS.CACHE_INDEX]: index });
  }

  return { removed: keysToRemove.length, remaining: Object.keys(index).length };
}

export async function clearAllCache() {
  const indexData = await chrome.storage.local.get(STORAGE_KEYS.CACHE_INDEX);
  const index = indexData[STORAGE_KEYS.CACHE_INDEX] || {};
  const storageKeys = Object.keys(index).map(getCacheStorageKey);
  storageKeys.push(STORAGE_KEYS.CACHE_INDEX);

  await chrome.storage.local.remove(storageKeys);
  if (hasSessionStorage()) {
    chrome.storage.session.clear().catch(() => {});
  }
  writesSinceCleanup = 0;
  return { cleared: storageKeys.length - 1 };
}

export async function getCacheStats() {
  const indexData = await chrome.storage.local.get(STORAGE_KEYS.CACHE_INDEX);
  const index = indexData[STORAGE_KEYS.CACHE_INDEX] || {};
  return { count: Object.keys(index).length };
}
