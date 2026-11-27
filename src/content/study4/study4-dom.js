(() => {
  const ns = (window.__VDICT_EXT__ = window.__VDICT_EXT__ || {});

  function isVisible(el) {
    if (!el || !(el instanceof Element)) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return el.offsetParent !== null || style.position === 'fixed';
  }

  function findOpenFlashcardModal() {
    const candidates = document.querySelectorAll('.modal.show, .modal[style*="display: block"], [role="dialog"]');
    for (const el of candidates) {
      if (!isVisible(el)) continue;
      const text = (el.textContent || '').toLowerCase();
      if (text.includes('tạo flashcard') || (text.includes('từ mới') && text.includes('định nghĩa'))) {
        return el;
      }
    }
    return null;
  }

  function findControlByLabel(modal, labelKeywords, options = {}) {
    const { allowTextarea = true, allowInput = true, nameHints = [], exactSelectors = [] } = options;

    // 0. Exact known Study4 selectors first (fast & immune to #collapseAddList collision)
    for (const sel of exactSelectors) {
      const found = modal.querySelector(sel);
      if (found) return found;
    }

    const controls = Array.from(modal.querySelectorAll('input, textarea')).filter((el) => {
      if (el.closest('#collapseAddList')) return false;
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (['hidden', 'file', 'checkbox', 'radio', 'submit', 'button'].includes(type)) return false;
      if (el.tagName === 'TEXTAREA' && !allowTextarea) return false;
      if (el.tagName === 'INPUT' && !allowInput) return false;
      return true;
    });

    // 1. Match by associated <label> (skip #collapseAddList)
    const labels = Array.from(modal.querySelectorAll('label')).filter(
      (label) => !label.closest('#collapseAddList')
    );
    for (const label of labels) {
      const labelText = (label.textContent || '').toLowerCase().trim();
      if (!labelKeywords.some((kw) => labelText === kw || labelText.startsWith(kw))) continue;

      const forId = label.getAttribute('for');
      if (forId) {
        const linked = modal.querySelector(`#${CSS.escape(forId)}, [name="${CSS.escape(forId)}"]`);
        if (linked && controls.includes(linked)) return linked;
      }

      const group = label.closest('.form-group, .mb-3, .col, [class*="col-"], div');
      if (group) {
        const inside = group.querySelector('input:not([type="file"]):not([type="hidden"]), textarea');
        if (inside && controls.includes(inside)) return inside;
      }
    }

    // 2. Match by name / id / placeholder
    for (const el of controls) {
      const hay = [
        el.getAttribute('name') || '',
        el.getAttribute('id') || '',
        el.getAttribute('placeholder') || '',
      ]
        .join(' ')
        .toLowerCase();

      if (nameHints.some((h) => hay.includes(h)) || labelKeywords.some((kw) => hay.includes(kw))) {
        return el;
      }
    }

    return null;
  }

  function getModalFields(modal) {
    return {
      word: findControlByLabel(modal, ['từ mới'], {
        allowTextarea: false,
        exactSelectors: ['#field-name', 'input[name="name"]'],
        nameHints: ['word', 'term', 'front'],
      }),
      definition: findControlByLabel(modal, ['định nghĩa'], {
        allowInput: true,
        allowTextarea: true,
        exactSelectors: ['#field-definition', 'textarea[name="definition"]'],
        nameHints: ['definition', 'meaning', 'back'],
      }),
      pos: findControlByLabel(modal, ['loại từ'], {
        allowTextarea: false,
        exactSelectors: ['#id_part_of_speech', 'input[name="part_of_speech"]'],
        nameHints: ['word_type', 'wordtype', 'pos', 'part_of_speech'],
      }),
      phonetic: findControlByLabel(modal, ['phiên âm'], {
        allowTextarea: false,
        exactSelectors: ['#id_pronunciation', 'input[name="pronunciation"]'],
        nameHints: ['pronunciation', 'phonetic', 'ipa'],
      }),
      examples: findControlByLabel(modal, ['ví dụ'], {
        allowInput: true,
        allowTextarea: true,
        exactSelectors: ['#field-examples', 'textarea[name="examples"]'],
        nameHints: ['example', 'examples'],
      }),
      note: findControlByLabel(modal, ['ghi chú'], {
        allowInput: true,
        allowTextarea: true,
        exactSelectors: ['#field-note', 'textarea[name="note"]'],
        nameHints: ['note', 'notes'],
      }),
    };
  }

  function findExpandToggle(modal) {
    const exact = modal.querySelector('button[data-target="#collapseOne"], [aria-controls="collapseOne"]');
    if (exact) return exact;

    const clickables = modal.querySelectorAll('a, button, [data-toggle="collapse"], [data-bs-toggle="collapse"]');
    for (const el of clickables) {
      const txt = (el.textContent || '').toLowerCase();
      if (txt.includes('thêm phiên âm') || txt.includes('ví dụ, ảnh, ghi chú')) {
        return el;
      }
    }
    return null;
  }

  async function expandAdvancedSection(modal) {
    const collapseEl = modal.querySelector('#collapseOne');
    if (collapseEl && collapseEl.classList.contains('show')) return true;

    const fields = getModalFields(modal);
    if (fields.phonetic && isVisible(fields.phonetic)) return true;

    const toggle = findExpandToggle(modal);
    if (!toggle) return false;

    toggle.click();

    // Wait briefly (up to 500ms) for Bootstrap collapse animation / DOM render
    const start = Date.now();
    while (Date.now() - start < 500) {
      if (collapseEl && collapseEl.classList.contains('show')) return true;
      const next = getModalFields(modal);
      if ((next.phonetic && isVisible(next.phonetic)) || (next.examples && isVisible(next.examples))) {
        return true;
      }
      await new Promise((r) => setTimeout(r, 40));
    }
    return true;
  }

  function setControlValue(el, value) {
    if (!el) return false;
    const strVal = value == null ? '' : String(value);
    const proto = el.tagName === 'TEXTAREA'
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;

    if (nativeSetter) {
      nativeSetter.call(el, strVal);
    } else {
      el.value = strVal;
    }

    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    return true;
  }

  function findSaveButton(modal) {
    const buttons = modal.querySelectorAll('button, input[type="submit"]');
    for (const btn of buttons) {
      const text = (btn.textContent || btn.value || '').trim().toLowerCase();
      if (text === 'lưu' || text === 'save') return btn;
    }
    return null;
  }

  function readModalValues(modal) {
    const f = getModalFields(modal);
    const rawExamples = (f.examples?.value || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 10)
      .map((line) => {
        const parts = line.split(/\s+—\s+|\s+-\s+/);
        return { en: parts[0] || line, vi: parts.slice(1).join(' — ') };
      });

    const rawPos = (f.pos?.value || '')
      .split(/[,;/]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    const rawDefs = (f.definition?.value || '')
      .split(/[\n;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    return {
      word: (f.word?.value || '').trim(),
      definitions: rawDefs,
      pos: rawPos,
      phonetic: (f.phonetic?.value || '').trim(),
      examples: rawExamples,
      note: (f.note?.value || '').trim(),
      source: 'study4',
    };
  }

  ns.study4Dom = {
    isVisible,
    findOpenFlashcardModal,
    getModalFields,
    expandAdvancedSection,
    setControlValue,
    findSaveButton,
    readModalValues,
  };
})();
