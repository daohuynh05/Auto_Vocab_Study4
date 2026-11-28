import { ERROR_CODES, MSG } from '../shared/constants.js';
import { sendTabMessage } from '../shared/messaging.js';
import {
  clearHistory,
  clearStudy4Draft,
  deleteHistoryItem,
  getGeminiApiKey,
  getHistory,
  getSettings,
  importHistoryItems,
  setStudy4Draft,
  updateHistoryItem,
  upsertHistoryItem,
} from '../shared/storage.js';
import {
  classifyQuery,
  normalizeCacheKey,
  normalizeQuery,
  suggestBaseForms,
} from '../shared/text-utils.js';
import { AdapterRegistry } from './adapters/adapter-registry.js';
import {
  cleanupCache,
  clearAllCache,
  getCachedEntry,
  getCacheStats,
  setCachedEntry,
} from './cache-manager.js';
import { batchSaveToStudy4, directSaveToStudy4, fetchStudy4Meta } from './study4-api.js';

const ALARM_CACHE_CLEANUP = 'vdict_daily_cache_cleanup';
const registry = new AdapterRegistry();
const inFlightRequests = new Map();

async function refreshPendingBadge() {
  try {
    const history = await getHistory();
    const pending = history.filter((item) => !item.syncedToStudy4).length;
    await chrome.action.setBadgeText({ text: pending > 0 ? String(pending > 99 ? '99+' : pending) : '' });
    if (pending > 0) {
      await chrome.action.setBadgeBackgroundColor({ color: '#2563eb' });
    }
  } catch {
    // Ignore badge errors in non-UI contexts
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM_CACHE_CLEANUP, { periodInMinutes: 1440 });
  refreshPendingBadge();
});

chrome.runtime.onStartup.addListener(() => {
  refreshPendingBadge();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm?.name === ALARM_CACHE_CLEANUP) {
    cleanupCache().catch(() => {});
  }
});

async function performLookup(rawWord, { skipHistory = false, bypassCache = false } = {}) {
  const query = normalizeQuery(rawWord);
  if (!query) {
    return {
      ok: false,
      error: {
        code: ERROR_CODES.INVALID_QUERY,
        message: 'Văn bản không hợp lệ (hãy chọn tối đa 500 ký tự tiếng Anh).',
        adapter: 'validator',
        status: null,
        detail: `Raw query: "${String(rawWord || '').slice(0, 40)}"`,
        attempts: [],
      },
    };
  }

  const queryType = classifyQuery(query);
  const cacheKey = normalizeCacheKey(query);
  const [settings, geminiApiKey] = await Promise.all([getSettings(), getGeminiApiKey()]);

  if (!bypassCache) {
    const cached = await getCachedEntry(cacheKey);
    if (cached) {
      if (!skipHistory && settings.autoSaveHistory) {
        upsertHistoryItem(cached).catch(() => {});
      }
      return { ok: true, entry: cached, fallbackWarnings: [], cached: true };
    }
  }

  // In-flight request coalescing
  if (inFlightRequests.has(cacheKey)) {
    return inFlightRequests.get(cacheKey);
  }

  const lookupPromise = (async () => {
    const result = await registry.lookupWithDiagnostics(query, {
      queryType,
      enableFallback: settings.enableFallbackAdapter,
      enableGeminiForPhrases: settings.enableGeminiForPhrases,
      enableGeminiFallback: settings.enableGeminiFallback,
      hasGeminiKey: Boolean(geminiApiKey),
      geminiApiKey,
      geminiModel: settings.geminiModel,
    });

    if (result.ok && result.entry) {
      setCachedEntry(cacheKey, result.entry, settings.cacheTtlDays).catch(() => {});
      if (!skipHistory && settings.autoSaveHistory) {
        upsertHistoryItem(result.entry).catch(() => {});
      }
      return { ...result, cached: false };
    }

    if (result.error?.code === ERROR_CODES.NOT_FOUND) {
      result.error.suggestions = suggestBaseForms(query);
    }
    return result;
  })();

  inFlightRequests.set(cacheKey, lookupPromise);
  try {
    return await lookupPromise;
  } finally {
    inFlightRequests.delete(cacheKey);
  }
}

async function handleStudy4SendDraft(draft, options = {}) {
  const saved = await setStudy4Draft(draft);
  const tabs = await chrome.tabs.query({ url: ['*://study4.com/*', '*://*.study4.com/*'] });

  if (tabs.length === 0) {
    return {
      ok: true,
      delivered: false,
      savedDraft: true,
      message: 'Đã lưu tạm cho Study4. Mở trang Study4 để điền nhanh.',
    };
  }

  // Prefer active Study4 tab in current window, otherwise the most recently accessed Study4 tab
  const targetTab = tabs.find((t) => t.active) || tabs[0];

  if (options.focusTab && targetTab.id != null) {
    await chrome.tabs.update(targetTab.id, { active: true }).catch(() => {});
    if (targetTab.windowId != null) {
      await chrome.windows.update(targetTab.windowId, { focused: true }).catch(() => {});
    }
  }

  try {
    const fillResp = await sendTabMessage(targetTab.id, MSG.STUDY4_FILL_FLASHCARD, {
      draft: saved,
    });
    return {
      ok: true,
      delivered: true,
      fillResult: fillResp || null,
    };
  } catch {
    return {
      ok: true,
      delivered: false,
      savedDraft: true,
      message: 'Đã lưu bản nháp. Vui lòng chuyển sang tab Study4 và bấm Điền ngay.',
    };
  }
}

async function routeMessage(message) {
  const { type, payload = {} } = message || {};

  switch (type) {
    case MSG.LOOKUP_WORD:
      return performLookup(payload.word, {
        skipHistory: Boolean(payload.skipHistory),
        bypassCache: Boolean(payload.bypassCache),
      });

    case MSG.PREFETCH_WORD:
      return performLookup(payload.word, { skipHistory: true, bypassCache: false });

    case MSG.SAVE_HISTORY: {
      const saved = await upsertHistoryItem(payload.entry);
      await refreshPendingBadge();
      return { ok: Boolean(saved), item: saved };
    }

    case MSG.UPDATE_HISTORY_ITEM: {
      const updated = await updateHistoryItem(payload.id || payload.word, payload.patch || {});
      await refreshPendingBadge();
      return { ok: Boolean(updated), item: updated };
    }

    case MSG.GET_HISTORY: {
      const items = await getHistory();
      return { ok: true, items };
    }

    case MSG.DELETE_HISTORY_ITEM: {
      const items = await deleteHistoryItem(payload.id || payload.word);
      await refreshPendingBadge();
      return { ok: true, items };
    }

    case MSG.CLEAR_HISTORY: {
      await clearHistory();
      await refreshPendingBadge();
      return { ok: true, items: [] };
    }

    case MSG.IMPORT_HISTORY: {
      const stats = await importHistoryItems(payload.items);
      await refreshPendingBadge();
      return { ok: true, ...stats };
    }

    case MSG.STUDY4_SEND_DRAFT:
      return handleStudy4SendDraft(payload.draft, { focusTab: Boolean(payload.focusTab) });

    case MSG.STUDY4_CLEAR_DRAFT:
      await clearStudy4Draft();
      return { ok: true };

    case MSG.STUDY4_GET_LISTS: {
      const meta = await fetchStudy4Meta({ forceRefresh: Boolean(payload.forceRefresh) });
      if (!meta.ok) return meta;
      return { ok: true, lists: meta.lists };
    }

    case MSG.STUDY4_DIRECT_SAVE: {
      const settings = await getSettings();
      const listId = payload.termListId || settings.study4DefaultListId || '';
      const res = await directSaveToStudy4(payload.entry, listId);
      if (res.ok) {
        await upsertHistoryItem({
          ...payload.entry,
          syncedToStudy4: true,
          study4ListName: res.listName || '',
        });
        await refreshPendingBadge();
      }
      return res;
    }

    case MSG.STUDY4_BATCH_SAVE: {
      const settings = await getSettings();
      const res = await batchSaveToStudy4(
        payload.entries || [],
        {
          termListId: payload.termListId || settings.study4DefaultListId || '',
          newListTitle: payload.newListTitle || '',
          newListDescription: payload.newListDescription || '',
        },
        async (entry, meta) => {
          await upsertHistoryItem({
            ...entry,
            syncedToStudy4: true,
            study4ListName: meta.listName || '',
          });
        }
      );
      await refreshPendingBadge();
      return res;
    }

    case MSG.GEMINI_TEST_KEY: {
      const adapter = registry.adapters.get('gemini');
      try {
        const entry = await adapter.lookup('in light of', {
          apiKey: payload.apiKey,
          model: payload.model || 'gemini-2.5-flash',
          queryType: 'phrase',
        });
        return { ok: true, sample: entry.definitions?.[0] || 'OK' };
      } catch (err) {
        return {
          ok: false,
          error: err?.toJSON ? err.toJSON() : { code: ERROR_CODES.INTERNAL_ERROR, message: err?.message },
        };
      }
    }

    case MSG.OPEN_OPTIONS:
      await chrome.runtime.openOptionsPage();
      return { ok: true };

    case MSG.CLEAR_CACHE: {
      const result = await clearAllCache();
      return { ok: true, ...result };
    }

    case MSG.GET_STATS: {
      const [history, cache] = await Promise.all([getHistory(), getCacheStats()]);
      return { ok: true, historyCount: history.length, cacheCount: cache.count };
    }

    default:
      return {
        ok: false,
        error: {
          code: ERROR_CODES.INTERNAL_ERROR,
          message: `Unknown message type: ${type}`,
        },
      };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  routeMessage(message)
    .then((res) => sendResponse(res))
    .catch((err) => {
      sendResponse({
        ok: false,
        error: {
          code: ERROR_CODES.INTERNAL_ERROR,
          message: err?.message || 'Service Worker error',
          detail: err?.stack || String(err),
          attempts: [],
        },
      });
    });
  return true;
});
