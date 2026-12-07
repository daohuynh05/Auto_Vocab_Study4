(() => {
  const ns = (window.__VDICT_EXT__ = window.__VDICT_EXT__ || {});

  function renderHeader(entry, settings, onClose) {
    const header = document.createElement('div');
    header.className = 'vd-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'vd-title-wrap';

    const wordEl = document.createElement('span');
    wordEl.className = entry.word && entry.word.length > 36 ? 'vd-word is-long' : 'vd-word';
    wordEl.textContent = entry.word;
    titleWrap.appendChild(wordEl);

    if (typeof entry.source === 'string' && entry.source.startsWith('gemini')) {
      const aiBadge = document.createElement('span');
      aiBadge.className = 'vd-badge vd-badge-ai';
      aiBadge.textContent = '✨ Gemini';
      aiBadge.title = entry.source;
      titleWrap.appendChild(aiBadge);
    } else if (entry.source === 'google_translate') {
      const gtBadge = document.createElement('span');
      gtBadge.className = 'vd-badge';
      gtBadge.textContent = '🌐 Google Dịch';
      titleWrap.appendChild(gtBadge);
    }

    if (entry.phonetic) {
      const ipaEl = document.createElement('span');
      ipaEl.className = 'vd-ipa';
      ipaEl.textContent = entry.phonetic;
      titleWrap.appendChild(ipaEl);
    }

    for (const p of (entry.pos || []).slice(0, 3)) {
      const badge = document.createElement('span');
      badge.className = 'vd-badge';
      badge.textContent = p;
      titleWrap.appendChild(badge);
    }

    const actions = document.createElement('div');
    actions.className = 'vd-hdr-actions';

    const ttsBtn = document.createElement('button');
    ttsBtn.type = 'button';
    ttsBtn.className = 'vd-mini-btn';
    ttsBtn.textContent = '🔊';
    ttsBtn.title = `Nghe phát âm (${settings.ttsAccent || 'en-US'})`;
    ttsBtn.addEventListener('click', () => {
      ns.utils.speakWord(entry.word, settings.ttsAccent, entry.audioUrl);
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'vd-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', onClose);

    actions.append(ttsBtn, closeBtn);
    header.append(titleWrap, actions);
    return header;
  }

  function renderDefinitionsSection(definitions, selectedSet) {
    const sec = document.createElement('div');
    sec.innerHTML = '<div class="vd-sec-title"><span>Nghĩa (tích chọn)</span></div>';
    const list = document.createElement('div');
    list.className = 'vd-list';

    definitions.slice(0, 8).forEach((def, idx) => {
      const row = document.createElement('label');
      row.className = 'vd-item';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = selectedSet.has(idx);
      cb.addEventListener('change', () => {
        if (cb.checked) selectedSet.add(idx);
        else selectedSet.delete(idx);
      });

      const txt = document.createElement('div');
      txt.className = 'vd-item-text';
      txt.textContent = def;

      const cp = document.createElement('button');
      cp.type = 'button';
      cp.className = 'vd-copy-inline';
      cp.textContent = '📋';
      cp.title = 'Copy nghĩa này';
      cp.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        await ns.utils.copyText(def);
        cp.textContent = '✓';
        setTimeout(() => (cp.textContent = '📋'), 1000);
      });

      row.append(cb, txt, cp);
      list.appendChild(row);
    });

    sec.appendChild(list);
    return sec;
  }

  function renderExamplesSection(examples, selectedSet) {
    const sec = document.createElement('div');
    sec.innerHTML = '<div class="vd-sec-title"><span>Ví dụ (song ngữ 1 dòng)</span></div>';
    const list = document.createElement('div');
    list.className = 'vd-list';

    examples.slice(0, 6).forEach((ex, idx) => {
      const row = document.createElement('label');
      row.className = 'vd-item';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = selectedSet.has(idx);
      cb.addEventListener('change', () => {
        if (cb.checked) selectedSet.add(idx);
        else selectedSet.delete(idx);
      });

      const txt = document.createElement('div');
      txt.className = 'vd-item-text';
      const enDiv = document.createElement('div');
      enDiv.className = 'vd-ex-en';
      enDiv.textContent = ex.en;
      txt.appendChild(enDiv);
      if (ex.vi) {
        const viDiv = document.createElement('div');
        viDiv.className = 'vd-ex-vi';
        viDiv.textContent = ex.vi;
        txt.appendChild(viDiv);
      }

      const cp = document.createElement('button');
      cp.type = 'button';
      cp.className = 'vd-copy-inline';
      cp.textContent = '📋';
      cp.title = 'Copy ví dụ này';
      cp.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        await ns.utils.copyText(ns.utils.formatBilingualExample(ex));
        cp.textContent = '✓';
        setTimeout(() => (cp.textContent = '📋'), 1000);
      });

      row.append(cb, txt, cp);
      list.appendChild(row);
    });

    sec.appendChild(list);
    return sec;
  }

  function renderKeyVocabSection(entry, onSendStudy4) {
    const sec = document.createElement('div');
    sec.innerHTML = '<div class="vd-sec-title"><span>Cụm từ đáng chú ý (1-click lưu Study4)</span></div>';
    const list = document.createElement('div');
    list.className = 'vd-list';

    const sentenceTranslation = Array.isArray(entry.definitions) ? entry.definitions[0] || '' : '';

    for (const kv of entry.keyVocabulary || []) {
      const row = document.createElement('div');
      row.className = 'vd-kv-row';

      const info = document.createElement('div');
      info.className = 'vd-kv-info';

      const termEl = document.createElement('div');
      termEl.className = 'vd-kv-term';
      termEl.textContent = `${kv.term}${kv.pos ? ` (${kv.pos})` : ''}`;

      const meanEl = document.createElement('div');
      meanEl.className = 'vd-kv-meaning';
      meanEl.textContent = kv.meaning;

      info.append(termEl, meanEl);

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'vd-kv-save';
      saveBtn.textContent = '⚡ +S4';
      saveBtn.title = 'Lưu thẳng cụm từ này vào Study4 (kèm câu gốc làm Ví dụ 1)';
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        saveBtn.textContent = '...';
        const phraseEntry = {
          word: kv.term,
          definitions: [kv.meaning],
          pos: [kv.pos || 'PHRASE'],
          phonetic: '',
          examples: [{ en: entry.word, vi: sentenceTranslation }],
          note: entry.note || '',
          source: 'gemini',
        };
        const msg = await onSendStudy4?.(phraseEntry);
        saveBtn.disabled = false;
        saveBtn.textContent = msg && msg.startsWith('✓') ? '✓ Đã lưu' : (msg || 'Lỗi');
      });

      row.append(info, saveBtn);
      list.appendChild(row);
    }

    sec.appendChild(list);
    return sec;
  }

  function renderContextBox(contextSentence, onInsert) {
    const ctxBox = document.createElement('div');
    ctxBox.className = 'vd-context-box';

    const quote = document.createElement('div');
    quote.className = 'vd-context-quote';
    quote.textContent = `"${contextSentence}"`;

    const addCtxBtn = document.createElement('button');
    addCtxBtn.type = 'button';
    addCtxBtn.className = 'vd-mini-btn';
    addCtxBtn.style.alignSelf = 'flex-start';
    addCtxBtn.textContent = '+ Dùng câu đang đọc làm Ví dụ 1';
    addCtxBtn.addEventListener('click', onInsert);

    ctxBox.append(quote, addCtxBtn);
    return ctxBox;
  }

  function renderFooter({ getPayload, onSaveHistory, onSendStudy4 }) {
    const footer = document.createElement('div');
    footer.className = 'vd-footer';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'vd-btn';
    copyBtn.textContent = '📋 Copy mẫu S4';
    copyBtn.addEventListener('click', async () => {
      await ns.utils.copyText(ns.utils.formatStudy4CopyTemplate(getPayload()));
      copyBtn.textContent = '✓ Đã copy';
      setTimeout(() => (copyBtn.textContent = '📋 Copy mẫu S4'), 1200);
    });

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'vd-btn';
    saveBtn.textContent = '☆ Lưu tạm';
    saveBtn.title = 'Lưu vào bảng tạm / lịch sử (chưa đẩy lên Study4)';
    saveBtn.addEventListener('click', async () => {
      const ok = await onSaveHistory?.(getPayload());
      saveBtn.textContent = ok ? '★ Đã vào tạm' : 'Lỗi lưu';
    });

    const s4Btn = document.createElement('button');
    s4Btn.type = 'button';
    s4Btn.className = 'vd-btn vd-btn-primary';
    const defaultLabel = '⚡ Lưu thẳng S4';
    s4Btn.textContent = defaultLabel;
    s4Btn.title = 'Lưu trực tiếp vào List Study4 đã chọn (không cần mở modal)';
    s4Btn.addEventListener('click', async () => {
      s4Btn.disabled = true;
      s4Btn.textContent = 'Đang lưu...';
      const msg = await onSendStudy4?.(getPayload());
      s4Btn.disabled = false;
      s4Btn.textContent = msg || '✓ Đã lưu S4';
      setTimeout(() => (s4Btn.textContent = defaultLabel), 2200);
    });

    footer.append(copyBtn, saveBtn, s4Btn);
    return footer;
  }

  function renderErrorBody({ word, error, rect, contextSentence, onTriggerLookup }) {
    const body = document.createElement('div');
    body.className = 'vd-body';

    const errBox = document.createElement('div');
    errBox.className = 'vd-err-box';

    const codeEl = document.createElement('span');
    codeEl.className = 'vd-err-code';
    codeEl.textContent = `${error?.code || 'ERROR'}${error?.adapter ? ` · ${error.adapter}` : ''}`;

    const msgEl = document.createElement('div');
    msgEl.textContent = error?.message || 'Tra từ thất bại.';
    errBox.append(codeEl, msgEl);

    if (Array.isArray(error?.suggestions) && error.suggestions.length > 0) {
      const sugWrap = document.createElement('div');
      sugWrap.className = 'vd-suggestions';
      for (const baseWord of error.suggestions) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vd-btn';
        btn.textContent = `Thử tra: ${baseWord}`;
        btn.addEventListener('click', () => onTriggerLookup?.(baseWord, rect, contextSentence));
        sugWrap.appendChild(btn);
      }
      errBox.appendChild(sugWrap);
    }

    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'vd-btn';
    retryBtn.style.alignSelf = 'flex-start';
    retryBtn.textContent = '↻ Thử lại';
    retryBtn.addEventListener('click', () => {
      onTriggerLookup?.(word, rect, contextSentence, { bypassCache: true });
    });

    const actionRow = document.createElement('div');
    actionRow.className = 'vd-suggestions';
    actionRow.appendChild(retryBtn);

    if (error?.code === 'API_KEY_MISSING' || (error?.code === 'AUTH_REQUIRED' && error?.adapter === 'gemini')) {
      const optBtn = document.createElement('button');
      optBtn.type = 'button';
      optBtn.className = 'vd-btn vd-btn-primary';
      optBtn.textContent = '⚙ Nhập Gemini API Key';
      optBtn.addEventListener('click', () => ns.utils.sendMessage('OPEN_OPTIONS'));
      actionRow.appendChild(optBtn);
    }
    errBox.appendChild(actionRow);

    if (Array.isArray(error?.attempts) && error.attempts.length > 0) {
      const details = document.createElement('details');
      details.className = 'vd-details';
      const summary = document.createElement('summary');
      summary.textContent = `Chi tiết kỹ thuật (${error.attempts.length} lần thử)`;
      const pre = document.createElement('pre');
      pre.textContent = JSON.stringify(error.attempts, null, 2);
      details.append(summary, pre);
      errBox.appendChild(details);
    }

    body.appendChild(errBox);
    return body;
  }

  ns.popupRender = {
    renderHeader,
    renderDefinitionsSection,
    renderExamplesSection,
    renderKeyVocabSection,
    renderContextBox,
    renderFooter,
    renderErrorBody,
  };
})();
