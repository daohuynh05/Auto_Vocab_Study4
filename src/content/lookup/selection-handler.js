(() => {
  const ns = (window.__VDICT_EXT__ = window.__VDICT_EXT__ || {});

  class SelectionHandler {
    constructor({ getSettings, popupUI, onLookup }) {
      this.getSettings = getSettings;
      this.popupUI = popupUI;
      this.onLookup = onLookup;
      this.debounceTimer = null;
      this.attached = false;
      this.justDismissedPos = null;
    }

    attach() {
      if (this.attached) return;
      this.attached = true;
      window.addEventListener('pointerdown', this.handleOutsideDown, { capture: true, passive: true });
      document.addEventListener('mouseup', this.handleMouseUp, { passive: true });
      document.addEventListener('keydown', this.handleKeyDown, { capture: true, passive: true });
    }

    isEditableTarget(target) {
      if (!target || !(target instanceof Element)) return false;
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      return Boolean(target.isContentEditable);
    }

    isModifierPressed(event, modifierKey) {
      if (modifierKey === 'Ctrl') return event.ctrlKey || event.metaKey;
      if (modifierKey === 'Shift') return event.shiftKey;
      return event.altKey;
    }

    handleOutsideDown = (event) => {
      if (this.popupUI.isEventInside(event)) {
        this.justDismissedPos = null;
        return;
      }
      if (this.popupUI.isCardOpen() || this.popupUI.iconEl) {
        this.popupUI.hideAll();
        this.justDismissedPos = { x: event.clientX, y: event.clientY, t: Date.now() };
      } else {
        this.justDismissedPos = null;
      }
    };

    handleMouseUp = (event) => {
      // Fail-fast #1: only left mouse button
      if (event.button !== 0) return;
      if (this.popupUI.isEventInside(event)) return;

      // Skip re-opening popup if this was a simple outside click that just dismissed it
      if (this.justDismissedPos) {
        const dx = Math.abs(event.clientX - this.justDismissedPos.x);
        const dy = Math.abs(event.clientY - this.justDismissedPos.y);
        const dt = Date.now() - this.justDismissedPos.t;
        this.justDismissedPos = null;
        if (dx < 5 && dy < 5 && dt < 400) return;
      }

      const settings = this.getSettings();
      // Fail-fast #2: disabled domain
      if (ns.utils.isDomainDisabled(settings.disabledDomains)) return;

      // Fail-fast #3: skip inputs if configured
      if (!settings.enableOnInputs && this.isEditableTarget(event.target)) return;

      // Always capture context sentence lightly on Study4 for in-modal Sentence Mining
      if (ns.utils.isStudy4Host()) {
        this.captureStudy4Context();
      }

      // Fail-fast #4: in key_modifier mode, bail out before touching Selection/Layout
      if (
        settings.triggerMode === 'key_modifier' &&
        !this.isModifierPressed(event, settings.modifierKey)
      ) {
        return;
      }

      clearTimeout(this.debounceTimer);
      this.debounceTimer = setTimeout(() => {
        this.processSelection(settings);
      }, 110);
    };

    handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        this.popupUI.hideAll();
        return;
      }

      // Alt+S shortcut when popup is open -> send to Study4
      if (event.altKey && event.key.toLowerCase() === 's' && this.popupUI.isCardOpen()) {
        const payload = this.popupUI.getSelectedPayload();
        if (payload) {
          this.popupUI.callbacks.onSendStudy4?.(payload);
        }
        return;
      }

      // Support selecting text first, then pressing modifier key in key_modifier mode
      const settings = this.getSettings();
      if (settings.triggerMode !== 'key_modifier') return;
      if (ns.utils.isDomainDisabled(settings.disabledDomains)) return;
      if (
        (settings.modifierKey === 'Alt' && event.key === 'Alt') ||
        (settings.modifierKey === 'Control' && event.key === 'Control') ||
        (settings.modifierKey === 'Ctrl' && (event.key === 'Control' || event.key === 'Meta')) ||
        (settings.modifierKey === 'Shift' && event.key === 'Shift')
      ) {
        this.processSelection(settings);
      }
    };

    captureStudy4Context() {
      const sel = window.getSelection();
      const raw = sel ? sel.toString() : '';
      const word = ns.utils.normalizeQuery(raw);
      if (!word) return;
      const sentence = ns.utils.extractContextSentence(sel, word);
      if (sentence) {
        ns.lastStudy4Context = {
          word: word.toLowerCase(),
          sentence,
          capturedAt: Date.now(),
        };
      }
    }

    processSelection(settings) {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;

      const word = ns.utils.normalizeQuery(sel.toString());
      if (!word) return;

      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) return;

      const contextSentence = ns.utils.extractContextSentence(sel, word);

      if (settings.triggerMode === 'floating_icon') {
        this.popupUI.showFloatingIcon(rect, word, contextSentence, settings);
      } else {
        this.onLookup(word, rect, contextSentence);
      }
    }
  }

  ns.SelectionHandler = SelectionHandler;
})();
