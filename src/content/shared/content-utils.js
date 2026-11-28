(() => {
  if (window.__VDICT_EXT__?.utils) return;
  const ns = (window.__VDICT_EXT__ = window.__VDICT_EXT__ || {});

  const DEFAULT_SETTINGS = {
    triggerMode: 'floating_icon',
    modifierKey: 'Alt',
    hoverPrefetch: true,
    enableOnInputs: false,
    autoSaveHistory: false,
    study4AutoFillModal: false,
    study4DefaultListId: '',
    ttsAccent: 'en-US',
    csvNoteFormat: 'pos_and_note',
    cacheTtlDays: 7,
    enableFallbackAdapter: false,
    autoLogStudy4Exams: true,
    enableExamReminder: true,
    disabledDomains: ['docs.google.com'],
  };

  function sanitizeText(str) {
    if (typeof str !== 'string') return '';
    return str
      .replace(/\u00A0/g, ' ')
      .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
      .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizeQuery(raw) {
    const base = sanitizeText(raw);
    if (!base || base.length > 500) return '';
    if (!/[a-zA-Z]/.test(base)) return '';
    const roughWords = base.split(/\s+/).filter(Boolean);
    const cleaned = roughWords.length <= 2
      ? base.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '').trim()
      : base.replace(/^[^a-zA-Z0-9"'(]+|[^a-zA-Z0-9.?!)"']+$/g, '').trim();
    if (!cleaned || cleaned.length > 500 || !/[a-zA-Z]/.test(cleaned)) return '';
    return cleaned;
  }

  function formatBilingualExample(ex) {
    if (!ex) return '';
    if (typeof ex === 'string') return sanitizeText(ex);
    const en = sanitizeText(ex.en || '');
    const vi = sanitizeText(ex.vi || '');
    if (en && vi) return `${en} — ${vi}`;
    return en || vi;
  }

  function formatStudy4CopyTemplate(entry) {
    const posText = Array.isArray(entry.pos) ? entry.pos.join(', ') : (entry.pos || '');
    const defText = Array.isArray(entry.definitions)
      ? entry.definitions.join('; ')
      : (entry.definitions || '');
    const examples = Array.isArray(entry.examples)
      ? entry.examples.map(formatBilingualExample).filter(Boolean).slice(0, 10)
      : [];

    const lines = [
      `Từ mới: ${entry.word || ''}`,
      `Định nghĩa: ${defText}`,
    ];
    if (posText) lines.push(`Loại từ: ${posText}`);
    if (entry.phonetic) lines.push(`Phiên âm: ${entry.phonetic}`);
    if (examples.length > 0) {
      lines.push('Ví dụ:');
      examples.forEach((line) => lines.push(`- ${line}`));
    }
    if (entry.note) lines.push(`Ghi chú: ${entry.note}`);
    return lines.join('\n');
  }

  function extractContextSentence(selection, selectedWord) {
    try {
      const node = selection?.anchorNode;
      if (!node) return '';
      let el = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
      while (el && el !== document.body) {
        const tag = el.tagName;
        if (/^(P|LI|DIV|TD|BLOCKQUOTE|ARTICLE|SECTION|SPAN)$/.test(tag)) {
          const text = sanitizeText(el.textContent || '');
          if (text.length >= selectedWord.length + 8 && text.length <= 1200) {
            const sentences = text.split(/(?<=[.!?])\s+/);
            const lowerWord = selectedWord.toLowerCase();
            const found = sentences.find((s) => s.toLowerCase().includes(lowerWord));
            const picked = sanitizeText(found || text);
            if (picked.length > 240) {
              const idx = picked.toLowerCase().indexOf(lowerWord);
              const start = Math.max(0, idx - 90);
              const end = Math.min(picked.length, idx + selectedWord.length + 110);
              return `${start > 0 ? '...' : ''}${picked.slice(start, end).trim()}${end < picked.length ? '...' : ''}`;
            }
            return picked;
          }
        }
        el = el.parentElement;
      }
    } catch {
      // Ignore DOM edge cases
    }
    return '';
  }

  function isStudy4Host() {
    return /(^|\.)study4\.com$/i.test(location.hostname);
  }

  function isDomainDisabled(disabledDomains) {
    if (!Array.isArray(disabledDomains) || disabledDomains.length === 0) return false;
    const host = location.hostname.toLowerCase();
    return disabledDomains.some((d) => {
      const clean = sanitizeText(d).toLowerCase();
      return clean && (host === clean || host.endsWith(`.${clean}`));
    });
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    }
  }

  function speakWord(word, accent = 'en-US', audioUrl = '') {
    if (audioUrl) {
      const audio = new Audio(audioUrl);
      audio.play().catch(() => speakTts(word, accent));
      return;
    }
    speakTts(word, accent);
  }

  function speakTts(word, accent) {
    if (!('speechSynthesis' in window) || !word) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(word);
    utter.lang = accent || 'en-US';
    utter.rate = 0.95;
    window.speechSynthesis.speak(utter);
  }

  function sendMessage(type, payload = {}) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type, payload }, (resp) => {
          if (chrome.runtime.lastError) {
            resolve({
              ok: false,
              error: {
                code: 'INTERNAL_ERROR',
                message: chrome.runtime.lastError.message || 'Mất kết nối với extension.',
                attempts: [],
              },
            });
            return;
          }
          resolve(resp || { ok: false, error: { code: 'INTERNAL_ERROR', message: 'Không có phản hồi.' } });
        });
      } catch (err) {
        resolve({ ok: false, error: { code: 'INTERNAL_ERROR', message: err?.message || 'Lỗi gửi message.' } });
      }
    });
  }

  ns.utils = {
    DEFAULT_SETTINGS,
    sanitizeText,
    normalizeQuery,
    formatBilingualExample,
    formatStudy4CopyTemplate,
    extractContextSentence,
    isStudy4Host,
    isDomainDisabled,
    copyText,
    speakWord,
    sendMessage,
  };
})();
