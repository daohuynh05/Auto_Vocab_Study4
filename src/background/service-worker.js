import { ERROR_CODES, MSG, STORAGE_KEYS } from '../shared/constants.js';
import {
  deleteExamAttempt,
  getDueExamAttempts,
  getExamLogs,
  importExamLogs,
  markAttemptReviewed,
  upsertExamAttempt,
} from '../shared/exam-storage.js';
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
import { listAvailableGeminiModels } from './adapters/gemini-adapter.js';
import {
  cleanupCache,
  clearAllCache,
  getCachedEntry,
  getCacheStats,
  setCachedEntry,
} from './cache-manager.js';
import { batchSaveToStudy4, directSaveToStudy4, fetchStudy4Meta } from './study4-api.js';

const ALARM_CACHE_CLEANUP = 'vdict_daily_cache_cleanup';
const ALARM_EXAM_REMINDER = 'vdict_exam_review_reminder';
const NOTIF_EXAM_REVIEW = 'vdict_exam_review_notif';
const registry = new AdapterRegistry();
const inFlightRequests = new Map();

async function checkAndNotifyExamReview() {
  try {
    const settings = await getSettings();
    if (!settings.enableExamReminder) return;

    const todayStr = new Date().toISOString().slice(0, 10);
    const meta = await chrome.storage.local.get(STORAGE_KEYS.EXAM_LAST_NOTIFIED);
    if (meta[STORAGE_KEYS.EXAM_LAST_NOTIFIED] === todayStr) return;

    const due = await getDueExamAttempts();
    if (due.length === 0) return;

    const first = due[0];
    await chrome.notifications.create(NOTIF_EXAM_REVIEW, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('assets/icons/icon128.png'),
      title: `📝 Có ${due.length} bài thi Study4 cần ôn lại hôm nay`,
      message: `${first.testTitle} (${first.attempt.partsLabel})${due.length > 1 ? ` và ${due.length - 1} bài khác` : ''}. Click để xem lại Note lỗi sai!`,
    });
    await chrome.storage.local.set({ [STORAGE_KEYS.EXAM_LAST_NOTIFIED]: todayStr });
  } catch {
    // Ignore notification permission/context errors
  }
}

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
  chrome.alarms.create(ALARM_EXAM_REMINDER, { periodInMinutes: 60 });
  refreshPendingBadge();
});

chrome.runtime.onStartup.addListener(() => {
  refreshPendingBadge();
  checkAndNotifyExamReview();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm?.name === ALARM_CACHE_CLEANUP) {
    cleanupCache().catch(() => {});
  } else if (alarm?.name === ALARM_EXAM_REMINDER) {
    checkAndNotifyExamReview();
  }
});

chrome.notifications?.onClicked?.addListener((notifId) => {
  if (notifId === NOTIF_EXAM_REVIEW) {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/ui/options.html#exams') });
    chrome.notifications.clear(notifId);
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
      enableGoogleTranslateSafetyNet: settings.enableGoogleTranslateSafetyNet,
      hasGeminiKey: Boolean(geminiApiKey),
      geminiApiKey,
      geminiModel: settings.geminiModel,
      geminiFallbackModels: settings.geminiFallbackModels,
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

    case MSG.EXAM_UPSERT_ATTEMPT: {
      const saved = await upsertExamAttempt(payload);
      return { ok: Boolean(saved), ...(saved || {}) };
    }

    case MSG.EXAM_GET_LOGS: {
      const logs = await getExamLogs();
      const due = await getDueExamAttempts();
      return { ok: true, logs, dueCount: due.length };
    }

    case MSG.EXAM_MARK_REVIEWED: {
      const att = await markAttemptReviewed(payload.testKey, payload.resultId, {
        resetToTomorrow: Boolean(payload.resetToTomorrow),
      });
      return { ok: Boolean(att), attempt: att };
    }

    case MSG.EXAM_DELETE_ATTEMPT: {
      const logs = await deleteExamAttempt(payload.testKey, payload.resultId);
      return { ok: true, logs };
    }

    case MSG.EXAM_IMPORT_LOGS: {
      const stats = await importExamLogs(payload.items);
      return { ok: true, ...stats };
    }

    case MSG.GEMINI_TEST_KEY: {
      const adapter = registry.adapters.get('gemini');
      try {
        const entry = await adapter.lookup('in light of', {
          apiKey: payload.apiKey,
          model: payload.model || 'gemini-3.8-flash',
          fallbackModels: payload.fallbackModels || '',
          queryType: 'phrase',
        });
        return { ok: true, sample: entry.definitions?.[0] || 'OK', modelUsed: entry.source };
      } catch (err) {
        return {
          ok: false,
          error: err?.toJSON ? err.toJSON() : { code: ERROR_CODES.INTERNAL_ERROR, message: err?.message },
        };
      }
    }

    case MSG.GEMINI_LIST_MODELS:
      return listAvailableGeminiModels(payload.apiKey);

    case MSG.OPEN_OPTIONS:
      if (payload.hash) {
        await chrome.tabs.create({ url: chrome.runtime.getURL(`src/ui/options.html#${payload.hash}`) });
      } else {
        await chrome.runtime.openOptionsPage();
      }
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
