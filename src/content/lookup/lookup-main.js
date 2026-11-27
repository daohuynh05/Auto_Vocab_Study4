(() => {
  if (window.__VDICT_LOOKUP_LOADED__) return;
  window.__VDICT_LOOKUP_LOADED__ = true;

  const ns = (window.__VDICT_EXT__ = window.__VDICT_EXT__ || {});
  const L1_MAX = 30;
  const l1Cache = new Map();
  let currentSettings = { ...ns.utils.DEFAULT_SETTINGS };

  function getL1(word) {
    const key = ns.utils.normalizeQuery(word).toLowerCase();
    return key ? l1Cache.get(key) || null : null;
  }

  function setL1(word, entry) {
    const key = ns.utils.normalizeQuery(word).toLowerCase();
    if (!key || !entry) return;
    if (l1Cache.has(key)) l1Cache.delete(key);
    l1Cache.set(key, entry);
    if (l1Cache.size > L1_MAX) {
      const oldestKey = l1Cache.keys().next().value;
      l1Cache.delete(oldestKey);
    }
  }

  // Expose L1 cache to Study4 filler on the same page for instant <1ms fill
  ns.l1Cache = { get: getL1, set: setL1 };

  async function loadSettings() {
    try {
      const data = await chrome.storage.sync.get('vdict_settings');
      currentSettings = { ...ns.utils.DEFAULT_SETTINGS, ...(data.vdict_settings || {}) };
    } catch {
      currentSettings = { ...ns.utils.DEFAULT_SETTINGS };
    }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.vdict_settings?.newValue) {
      currentSettings = { ...ns.utils.DEFAULT_SETTINGS, ...changes.vdict_settings.newValue };
    }
  });

  async function runLookup(word, rect, contextSentence = '', options = {}) {
    if (!options.bypassCache) {
      const hit = getL1(word);
      if (hit) {
        popupUI.showResult(hit, rect, contextSentence, currentSettings, []);
        return;
      }
    }

    popupUI.showLoading(word, rect);
    const resp = await ns.utils.sendMessage('LOOKUP_WORD', {
      word,
      bypassCache: Boolean(options.bypassCache),
    });

    if (resp?.ok && resp.entry) {
      setL1(word, resp.entry);
      popupUI.showResult(
        resp.entry,
        rect,
        contextSentence,
        currentSettings,
        resp.fallbackWarnings || []
      );
    } else {
      popupUI.showError(word, resp?.error, rect, contextSentence);
    }
  }

  const popupUI = new ns.LookupPopupUI({
    onTriggerLookup: (word, rect, contextSentence, options) => {
      runLookup(word, rect, contextSentence, options);
    },
    onPrefetch: async (word) => {
      if (getL1(word)) return;
      const resp = await ns.utils.sendMessage('PREFETCH_WORD', { word });
      if (resp?.ok && resp.entry) {
        setL1(word, resp.entry);
      }
    },
    onSaveHistory: async (entry) => {
      const resp = await ns.utils.sendMessage('SAVE_HISTORY', { entry });
      return Boolean(resp?.ok);
    },
    onSendStudy4: async (entry) => {
      // If Study4 flashcard modal is already open on current page, fill it directly
      if (
        ns.utils.isStudy4Host() &&
        ns.study4Dom?.findOpenFlashcardModal?.() &&
        typeof ns.fillStudy4Modal === 'function'
      ) {
        const res = await ns.fillStudy4Modal(entry);
        if (res?.ok) return `✓ Điền ${res.filledCount} ô`;
      }

      // Otherwise: 1-click Direct Save straight to Study4 list via API!
      const resp = await ns.utils.sendMessage('STUDY4_DIRECT_SAVE', {
        entry,
        termListId: currentSettings.study4DefaultListId || '',
      });
      if (resp?.ok) {
        return resp.listName ? `✓ Đã lưu (${resp.listName})` : `✓ Đã lưu #${resp.id}`;
      }
      if (resp?.error?.code === 'AUTH_REQUIRED') {
        return 'Cần đăng nhập S4';
      }
      return resp?.error?.code ? `Lỗi ${resp.error.code}` : 'Lỗi lưu S4';
    },
  });

  const handler = new ns.SelectionHandler({
    getSettings: () => currentSettings,
    popupUI,
    onLookup: (word, rect, contextSentence) => runLookup(word, rect, contextSentence),
  });

  loadSettings().finally(() => {
    handler.attach();
  });
})();
