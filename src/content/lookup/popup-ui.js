(() => {
  const ns = (window.__VDICT_EXT__ = window.__VDICT_EXT__ || {});

  class LookupPopupUI {
    constructor(callbacks = {}) {
      this.callbacks = callbacks;
      this.host = null;
      this.shadow = null;
      this.iconEl = null;
      this.cardEl = null;
      this.currentEntry = null;
      this.currentContext = '';
      this.selectedDefIdx = new Set();
      this.selectedExIdx = new Set();
      this.hoverTimer = null;
    }

    ensureMounted() {
      if (this.shadow) return;
      this.host = document.createElement('div');
      this.host.id = 'vdict-study4-shadow-host';
      this.shadow = this.host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = ns.POPUP_STYLES || '';
      this.shadow.appendChild(style);
      document.documentElement.appendChild(this.host);
    }

    isEventInside(event) {
      if (!this.host) return false;
      const path = event.composedPath ? event.composedPath() : [];
      return path.includes(this.host);
    }

    isCardOpen() {
      return Boolean(this.cardEl);
    }

    hideIcon() {
      clearTimeout(this.hoverTimer);
      if (this.iconEl) {
        this.iconEl.remove();
        this.iconEl = null;
      }
    }

    hideAll() {
      this.hideIcon();
      if (this.cardEl) {
        this.cardEl.remove();
        this.cardEl = null;
      }
      this.currentEntry = null;
    }

    showFloatingIcon(rect, word, contextSentence, settings) {
      this.ensureMounted();
      this.hideAll();

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vd-icon-btn';
      btn.textContent = 'V';
      btn.title = `Tra "${word}" (VDict)`;

      const preferBelow = ns.utils.isStudy4Host();
      const top = preferBelow
        ? Math.min(window.innerHeight - 38, rect.bottom + 8)
        : Math.max(8, rect.top - 36);
      const left = Math.min(window.innerWidth - 38, Math.max(8, rect.right + 4));

      btn.style.top = `${top}px`;
      btn.style.left = `${left}px`;

      if (settings.hoverPrefetch) {
        btn.addEventListener('mouseenter', () => {
          this.hoverTimer = setTimeout(() => this.callbacks.onPrefetch?.(word), 110);
        });
        btn.addEventListener('mouseleave', () => clearTimeout(this.hoverTimer));
      }

      btn.addEventListener('mousedown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.hideIcon();
        this.callbacks.onTriggerLookup?.(word, rect, contextSentence);
      });

      this.shadow.appendChild(btn);
      this.iconEl = btn;
    }

    positionCard(card, rect) {
      const cardWidth = Math.min(368, window.innerWidth - 20);
      const estHeight = 320;
      const margin = 10;

      let left = rect.left;
      if (left + cardWidth > window.innerWidth - margin) {
        left = window.innerWidth - cardWidth - margin;
      }
      left = Math.max(margin, left);

      const spaceBelow = window.innerHeight - rect.bottom - margin;
      const preferBelow = ns.utils.isStudy4Host() || spaceBelow >= estHeight || spaceBelow >= rect.top;
      let top = preferBelow ? rect.bottom + 8 : Math.max(margin, rect.top - estHeight - 8);
      if (top + 180 > window.innerHeight) {
        top = Math.max(margin, window.innerHeight - estHeight - margin);
      }

      card.style.left = `${Math.round(left)}px`;
      card.style.top = `${Math.round(top)}px`;
    }

    attachDrag(card) {
      const header = card.querySelector('.vd-header');
      if (!header || header.dataset.vdDragBound) return;
      header.dataset.vdDragBound = '1';
      header.title = 'Kéo để di chuyển khung dịch';

      let dragState = null;
      header.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button')) return;
        const rect = card.getBoundingClientRect();
        dragState = {
          startX: e.clientX,
          startY: e.clientY,
          origLeft: rect.left,
          origTop: rect.top,
        };
        header.setPointerCapture(e.pointerId);
      });

      header.addEventListener('pointermove', (e) => {
        if (!dragState) return;
        const rect = card.getBoundingClientRect();
        const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
        const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
        const nextLeft = Math.min(Math.max(dragState.origLeft + (e.clientX - dragState.startX), 8), maxLeft);
        const nextTop = Math.min(Math.max(dragState.origTop + (e.clientY - dragState.startY), 8), maxTop);
        card.style.left = `${Math.round(nextLeft)}px`;
        card.style.top = `${Math.round(nextTop)}px`;
      });

      const stopDrag = () => {
        dragState = null;
      };
      header.addEventListener('pointerup', stopDrag);
      header.addEventListener('pointercancel', stopDrag);
    }

    showLoading(word, rect) {
      this.ensureMounted();
      this.hideAll();

      const card = document.createElement('div');
      card.className = 'vd-card';
      card.innerHTML = `
        <div class="vd-header">
          <div class="vd-title-wrap">
            <span class="vd-word"></span>
            <span class="vd-ipa">Đang tra VDict...</span>
          </div>
          <button type="button" class="vd-close" aria-label="Đóng">×</button>
        </div>
        <div class="vd-body">
          <div class="vd-skeleton-line" style="width:85%"></div>
          <div class="vd-skeleton-line" style="width:68%"></div>
          <div class="vd-skeleton-line" style="width:92%"></div>
        </div>
      `;
      card.querySelector('.vd-word').textContent = word;
      card.querySelector('.vd-close').addEventListener('click', () => this.hideAll());
      card.addEventListener('mousedown', (e) => e.stopPropagation());

      this.positionCard(card, rect);
      this.attachDrag(card);
      this.shadow.appendChild(card);
      this.cardEl = card;
    }

    getSelectedPayload() {
      const entry = this.currentEntry;
      if (!entry) return null;

      const definitions = (entry.definitions || []).filter((_, i) => this.selectedDefIdx.has(i));
      const examples = (entry.examples || []).filter((_, i) => this.selectedExIdx.has(i));

      return {
        ...entry,
        definitions: definitions.length > 0 ? definitions : (entry.definitions || []).slice(0, 1),
        examples,
      };
    }

    showResult(entry, rect, contextSentence, settings, fallbackWarnings = []) {
      this.ensureMounted();
      this.hideAll();

      this.currentEntry = {
        ...entry,
        examples: Array.isArray(entry.examples) ? [...entry.examples] : [],
      };
      this.currentContext = contextSentence || '';
      this.selectedDefIdx = new Set(this.currentEntry.definitions.length > 0 ? [0] : []);
      this.selectedExIdx = new Set(this.currentEntry.examples.slice(0, 2).map((_, i) => i));

      const card = document.createElement('div');
      card.className = 'vd-card';
      card.addEventListener('mousedown', (e) => e.stopPropagation());

      this.renderCardContent(card, settings, fallbackWarnings);
      this.positionCard(card, rect);
      this.attachDrag(card);
      this.shadow.appendChild(card);
      this.cardEl = card;
    }

    renderCardContent(card, settings, fallbackWarnings = []) {
      const entry = this.currentEntry;
      const r = ns.popupRender;
      card.innerHTML = '';

      card.appendChild(r.renderHeader(entry, settings, () => this.hideAll()));

      const body = document.createElement('div');
      body.className = 'vd-body';

      if (fallbackWarnings.length > 0) {
        const warn = document.createElement('div');
        warn.className = 'vd-warn';
        const first = fallbackWarnings[0];
        warn.textContent = `Nguồn dự phòng (${entry.source}) — ${first.adapter} lỗi: ${first.code}`;
        body.appendChild(warn);
      }

      if (entry.definitions.length > 0) {
        body.appendChild(r.renderDefinitionsSection(entry.definitions, this.selectedDefIdx));
      }
      if (Array.isArray(entry.keyVocabulary) && entry.keyVocabulary.length > 0) {
        body.appendChild(r.renderKeyVocabSection(entry, this.callbacks.onSendStudy4));
      }
      if (entry.examples.length > 0) {
        body.appendChild(r.renderExamplesSection(entry.examples, this.selectedExIdx));
      }
      if (this.currentContext) {
        body.appendChild(
          r.renderContextBox(this.currentContext, () => {
            this.currentEntry.examples.unshift({ en: this.currentContext, vi: '' });
            const nextSelected = new Set([0]);
            for (const i of this.selectedExIdx) {
              if (i + 1 < 6) nextSelected.add(i + 1);
            }
            this.selectedExIdx = nextSelected;
            this.currentContext = '';
            this.renderCardContent(card, settings, fallbackWarnings);
          })
        );
      }
      if (entry.note) {
        const noteEl = document.createElement('div');
        noteEl.className = 'vd-note';
        noteEl.textContent = `Ghi chú: ${entry.note}`;
        body.appendChild(noteEl);
      }

      card.appendChild(body);
      card.appendChild(
        r.renderFooter({
          getPayload: () => this.getSelectedPayload(),
          onSaveHistory: this.callbacks.onSaveHistory,
          onSendStudy4: this.callbacks.onSendStudy4,
        })
      );
      this.attachDrag(card);
    }

    showError(word, error, rect, contextSentence) {
      this.ensureMounted();
      this.hideAll();

      const card = document.createElement('div');
      card.className = 'vd-card';
      card.addEventListener('mousedown', (e) => e.stopPropagation());

      const header = document.createElement('div');
      header.className = 'vd-header';
      header.innerHTML = '<div class="vd-title-wrap"><span class="vd-word"></span></div><button type="button" class="vd-close">×</button>';
      header.querySelector('.vd-word').textContent = word;
      header.querySelector('.vd-close').addEventListener('click', () => this.hideAll());

      const body = ns.popupRender.renderErrorBody({
        word,
        error,
        rect,
        contextSentence,
        onTriggerLookup: this.callbacks.onTriggerLookup,
      });

      card.append(header, body);
      this.positionCard(card, rect);
      this.attachDrag(card);
      this.shadow.appendChild(card);
      this.cardEl = card;
    }
  }

  ns.LookupPopupUI = LookupPopupUI;
})();
