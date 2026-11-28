(() => {
  if (window.__VDICT_STUDY4_LOADED__) return;
  window.__VDICT_STUDY4_LOADED__ = true;

  const ns = (window.__VDICT_EXT__ = window.__VDICT_EXT__ || {});
  const dom = ns.study4Dom;
  const ui = ns.study4Ui;
  const utils = ns.utils;

  let settings = { ...utils.DEFAULT_SETTINGS };
  let activeDraft = null;

  async function loadSettings() {
    try {
      const data = await chrome.storage.sync.get('vdict_settings');
      settings = { ...utils.DEFAULT_SETTINGS, ...(data.vdict_settings || {}) };
    } catch {
      settings = { ...utils.DEFAULT_SETTINGS };
    }
  }

  async function toggleAutoFillSetting() {
    settings = { ...settings, study4AutoFillModal: !settings.study4AutoFillModal };
    await chrome.storage.sync.set({ vdict_settings: settings });
    return settings.study4AutoFillModal;
  }

  async function fillModalWithEntry(entry, modalOverride = null) {
    const modal = modalOverride || dom.findOpenFlashcardModal();
    if (!modal) return { ok: false, reason: 'MODAL_NOT_OPEN', filledCount: 0 };

    await dom.expandAdvancedSection(modal);
    const fields = dom.getModalFields(modal);

    let filledCount = 0;
    const defText = Array.isArray(entry.definitions)
      ? entry.definitions.join('; ')
      : (entry.definitions || '');
    const posText = Array.isArray(entry.pos) ? entry.pos.join(', ') : (entry.pos || '');
    const exLines = Array.isArray(entry.examples)
      ? entry.examples.map(utils.formatBilingualExample).filter(Boolean).slice(0, 10).join('\n')
      : '';

    if (fields.word && !fields.word.value.trim()) {
      dom.setControlValue(fields.word, entry.word || '');
      filledCount += 1;
    }
    if (fields.definition && defText) {
      dom.setControlValue(fields.definition, defText);
      filledCount += 1;
    }
    if (fields.pos && posText) {
      dom.setControlValue(fields.pos, posText);
      filledCount += 1;
    }
    if (fields.phonetic && entry.phonetic) {
      dom.setControlValue(fields.phonetic, entry.phonetic);
      filledCount += 1;
    }
    if (fields.examples && exLines) {
      dom.setControlValue(fields.examples, exLines);
      filledCount += 1;
    }
    if (fields.note && entry.note) {
      dom.setControlValue(fields.note, entry.note);
      filledCount += 1;
    }

    // NEVER click Save button automatically!
    ui.showToast(`Đã điền ${filledCount} trường cho "${entry.word}". Hãy kiểm tra rồi bấm Lưu.`);
    return { ok: true, filledCount };
  }

  ns.fillStudy4Modal = (entry) => fillModalWithEntry(entry);

  function getContextForWord(word) {
    const ctx = ns.lastStudy4Context;
    if (!ctx || !word || Date.now() - ctx.capturedAt > 10 * 60 * 1000) return '';
    const norm = utils.normalizeQuery(word).toLowerCase();
    return ctx.word === norm || ctx.sentence.toLowerCase().includes(norm) ? ctx.sentence : '';
  }

  function attachPassiveSaveHook(modal) {
    const saveBtn = dom.findSaveButton(modal);
    if (!saveBtn || saveBtn.dataset.vdictSaveHooked) return;
    saveBtn.dataset.vdictSaveHooked = '1';

    saveBtn.addEventListener(
      'click',
      () => {
        const values = dom.readModalValues(modal);
        if (values.word) {
          utils.sendMessage('SAVE_HISTORY', {
            entry: { ...values, syncedToStudy4: true },
          });
        }
      },
      { passive: true }
    );
  }

  function mountInModalAssistant(modal) {
    attachPassiveSaveHook(modal);
    if (modal.querySelector('.vdict-s4-bar')) return;

    const fields = dom.getModalFields(modal);
    if (!fields.definition) return;

    const bar = document.createElement('div');
    bar.className = 'vdict-s4-bar';
    bar.style.cssText = [
      'margin:6px 0 8px', 'padding:8px 10px', 'border-radius:8px',
      'background:#eff6ff', 'border:1px solid #bfdbfe',
      'font-family:system-ui,-apple-system,sans-serif', 'font-size:12px', 'color:#1e3a8a',
      'display:flex', 'flex-direction:column', 'gap:6px',
    ].join(';');

    const topRow = document.createElement('div');
    topRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';

    const fillBtn = document.createElement('button');
    fillBtn.type = 'button';
    fillBtn.textContent = '⚡ Tra & Điền VDict';
    fillBtn.style.cssText = 'border:none;background:#2563eb;color:#fff;font-weight:600;padding:5px 10px;border-radius:6px;cursor:pointer;font-size:12px;';

    const autoBtn = document.createElement('button');
    autoBtn.type = 'button';
    autoBtn.style.cssText = 'border:1px solid #93c5fd;background:#fff;color:#1e40af;padding:4px 8px;border-radius:6px;cursor:pointer;font-size:11px;font-weight:600;';
    const syncAutoLabel = () => {
      autoBtn.textContent = `Tự động điền: ${settings.study4AutoFillModal ? 'Bật' : 'Tắt'}`;
    };
    syncAutoLabel();
    autoBtn.addEventListener('click', async () => {
      await toggleAutoFillSetting();
      syncAutoLabel();
    });

    const chipRow = document.createElement('div');
    chipRow.style.cssText = 'display:none;flex-wrap:wrap;gap:5px;align-items:center;';

    const statusEl = document.createElement('div');
    statusEl.style.cssText = 'font-size:11px;color:#b91c1c;display:none;';

    async function runModalLookupAndFill() {
      const currentFields = dom.getModalFields(modal);
      const word = utils.normalizeQuery(currentFields.word?.value || '');
      if (!word) {
        ui.showToast('Chưa có từ vựng trong ô "Từ mới".', true);
        return;
      }

      fillBtn.disabled = true;
      fillBtn.textContent = 'Đang tra VDict...';
      statusEl.style.display = 'none';

      let entry = ns.l1Cache?.get(word) || null;
      let respError = null;
      if (!entry) {
        const resp = await utils.sendMessage('LOOKUP_WORD', { word });
        if (resp?.ok && resp.entry) {
          entry = resp.entry;
          ns.l1Cache?.set(word, entry);
        } else {
          respError = resp?.error;
        }
      }

      fillBtn.disabled = false;
      fillBtn.textContent = '⚡ Tra & Điền VDict';

      if (!entry) {
        statusEl.style.display = 'block';
        statusEl.textContent = `[${respError?.code || 'ERROR'}] ${respError?.message || 'Tra từ thất bại.'}`;
        return;
      }

      await fillModalWithEntry(entry, modal);
      ui.renderQuickChips(chipRow, entry, getContextForWord(entry.word), modal);
    }

    fillBtn.addEventListener('click', runModalLookupAndFill);
    topRow.append(fillBtn, autoBtn);
    bar.append(topRow, chipRow, statusEl);

    const defGroup = fields.definition.closest('.form-group, .mb-3, div') || fields.definition.parentElement;
    defGroup.insertBefore(bar, defGroup.firstChild);

    if (
      settings.study4AutoFillModal &&
      fields.word?.value?.trim() &&
      !fields.definition.value.trim()
    ) {
      runModalLookupAndFill();
    }
  }

  function showPendingDraft(draft) {
    activeDraft = draft;
    ui.showDraftBanner(draft, {
      onFill: async () => {
        const res = await fillModalWithEntry(activeDraft);
        if (res.ok) {
          ui.removeDraftBanner();
          utils.sendMessage('STUDY4_CLEAR_DRAFT');
        } else {
          ui.showToast('Hãy mở modal "Tạo flashcard" trước rồi bấm Điền ngay.', true);
        }
      },
      onDismiss: () => {
        ui.removeDraftBanner();
        utils.sendMessage('STUDY4_CLEAR_DRAFT');
      },
    });
  }

  function checkAndMountModal() {
    const modal = dom.findOpenFlashcardModal();
    if (modal) mountInModalAssistant(modal);
  }

  document.addEventListener(
    'click',
    (event) => {
      const txt = (event.target?.textContent || '').toLowerCase();
      if (txt.includes('flashcard') || txt.includes('tạo mới')) {
        setTimeout(checkAndMountModal, 120);
        setTimeout(checkAndMountModal, 380);
      }
    },
    { passive: true }
  );

  if (document.body) {
    new MutationObserver(() => setTimeout(checkAndMountModal, 80)).observe(document.body, {
      childList: true,
      subtree: false,
    });
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'STUDY4_FILL_FLASHCARD' && message.payload?.draft) {
      const draft = message.payload.draft;
      fillModalWithEntry(draft).then((res) => {
        if (!res.ok) showPendingDraft(draft);
        else {
          ui.removeDraftBanner();
          utils.sendMessage('STUDY4_CLEAR_DRAFT');
        }
        sendResponse(res);
      });
      return true;
    }
    return false;
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.vdict_settings?.newValue) {
      settings = { ...utils.DEFAULT_SETTINGS, ...changes.vdict_settings.newValue };
    }
    if (area === 'local' && changes.vdict_study4_draft) {
      const next = changes.vdict_study4_draft.newValue;
      if (next) showPendingDraft(next);
      else ui.removeDraftBanner();
    }
  });

  loadSettings().then(async () => {
    checkAndMountModal();
    try {
      const data = await chrome.storage.local.get('vdict_study4_draft');
      if (data.vdict_study4_draft) showPendingDraft(data.vdict_study4_draft);
    } catch {
      // Ignore
    }
  });
})();
