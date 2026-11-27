(() => {
  const ns = (window.__VDICT_EXT__ = window.__VDICT_EXT__ || {});
  let toastTimer = null;
  let draftBannerEl = null;

  function showToast(message, isError = false) {
    let el = document.getElementById('vdict-s4-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'vdict-s4-toast';
      el.style.cssText = [
        'position:fixed', 'right:16px', 'bottom:16px', 'z-index:2147483647',
        'padding:10px 14px', 'border-radius:10px', 'font-size:13px', 'font-weight:600',
        'font-family:system-ui,-apple-system,sans-serif', 'box-shadow:0 8px 24px rgba(15,23,42,.2)',
        'max-width:340px', 'transition:opacity .2s ease',
      ].join(';');
      document.documentElement.appendChild(el);
    }
    el.style.background = isError ? '#991b1b' : '#1e293b';
    el.style.color = '#ffffff';
    el.textContent = message;
    el.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (el) el.style.opacity = '0';
    }, 3200);
  }

  function removeDraftBanner() {
    if (draftBannerEl) {
      draftBannerEl.remove();
      draftBannerEl = null;
    }
  }

  function showDraftBanner(draft, { onFill, onDismiss }) {
    removeDraftBanner();
    if (!draft?.word) return;

    const banner = document.createElement('div');
    banner.style.cssText = [
      'position:fixed', 'right:16px', 'bottom:64px', 'z-index:2147483646',
      'background:#0f172a', 'color:#fff', 'padding:10px 12px', 'border-radius:10px',
      'box-shadow:0 10px 28px rgba(15,23,42,.28)', 'font-family:system-ui,sans-serif',
      'font-size:12px', 'display:flex', 'align-items:center', 'gap:8px', 'max-width:360px',
    ].join(';');

    const text = document.createElement('span');
    text.textContent = `Từ chờ điền: "${draft.word}"`;

    const fillBtn = document.createElement('button');
    fillBtn.type = 'button';
    fillBtn.textContent = 'Điền ngay';
    fillBtn.style.cssText = 'border:none;background:#2563eb;color:#fff;padding:5px 9px;border-radius:6px;font-weight:600;cursor:pointer;font-size:12px;';
    fillBtn.addEventListener('click', onFill);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.style.cssText = 'border:none;background:transparent;color:#94a3b8;font-size:16px;cursor:pointer;';
    closeBtn.addEventListener('click', onDismiss);

    banner.append(text, fillBtn, closeBtn);
    document.documentElement.appendChild(banner);
    draftBannerEl = banner;
  }

  function renderQuickChips(container, entry, contextSentence, modal) {
    const dom = ns.study4Dom;
    container.innerHTML = '';
    const defs = (entry.definitions || []).slice(0, 4);

    if (defs.length <= 1 && !contextSentence) {
      container.style.display = 'none';
      return;
    }

    container.style.display = 'flex';
    if (defs.length > 1) {
      defs.forEach((def, idx) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.textContent = `Nghĩa ${idx + 1}`;
        chip.title = def;
        chip.style.cssText = [
          'border:1px solid #cbd5e1', 'background:#fff', 'color:#0f172a',
          'padding:2px 7px', 'border-radius:999px', 'font-size:11px', 'cursor:pointer',
        ].join(';');
        chip.addEventListener('click', () => {
          const f = dom.getModalFields(modal);
          if (f.definition) dom.setControlValue(f.definition, def);
        });
        container.appendChild(chip);
      });
    }

    if (contextSentence) {
      const ctxBtn = document.createElement('button');
      ctxBtn.type = 'button';
      ctxBtn.textContent = '+ Chèn câu trong đề';
      ctxBtn.title = contextSentence;
      ctxBtn.style.cssText = [
        'border:1px dashed #2563eb', 'background:#fff', 'color:#1d4ed8',
        'padding:2px 8px', 'border-radius:999px', 'font-size:11px', 'font-weight:600', 'cursor:pointer',
      ].join(';');
      ctxBtn.addEventListener('click', () => {
        const f = dom.getModalFields(modal);
        if (!f.examples) return;
        const current = f.examples.value.trim();
        if (current.includes(contextSentence)) return;
        const next = current ? `${contextSentence}\n${current}` : contextSentence;
        dom.setControlValue(f.examples, next.split(/\r?\n/).slice(0, 10).join('\n'));
        ctxBtn.textContent = '✓ Đã chèn câu đề';
      });
      container.appendChild(ctxBtn);
    }
  }

  ns.study4Ui = {
    showToast,
    showDraftBanner,
    removeDraftBanner,
    renderQuickChips,
  };
})();
