(() => {
  if (window.__VDICT_STUDY4_EXAM_LOG_LOADED__) return;
  window.__VDICT_STUDY4_EXAM_LOG_LOADED__ = true;

  const ns = (window.__VDICT_EXT__ = window.__VDICT_EXT__ || {});
  const utils = ns.utils;

  function parseStudy4ExamUrl(href) {
    try {
      const u = new URL(href);
      const path = u.pathname;
      const m = /^(\/tests\/[^/]+(?:\/[^/]+)?)\/(results|details)\/([^/]+)/i.exec(path);
      if (!m) return null;
      return {
        testKey: m[1].toLowerCase(),
        resultId: m[3],
        resultUrl: `${u.origin}${path}${u.search}`,
      };
    } catch {
      return null;
    }
  }

  function detectTestTitle(fallbackKey) {
    const h1 = document.querySelector('h1');
    let raw = utils.sanitizeText(h1?.textContent || document.title || fallbackKey);
    raw = raw
      .replace(/^kết quả luyện tập\s*:\s*/i, '')
      .replace(/^đáp án chi tiết\s*:\s*/i, '')
      .replace(/\s*\|\s*study4.*$/i, '')
      .trim();
    return raw || fallbackKey;
  }

  function detectPartsFromPage() {
    const found = new Set();
    const candidates = document.querySelectorAll(
      'h1, h2, h3, h4, .nav-link, .badge, .test-questions-list-wrapper, .result-score-box, [class*="part"]'
    );
    let hasFullHint = false;
    for (const el of candidates) {
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 160) continue;
      if (/\bfull\s*test\b/i.test(txt)) hasFullHint = true;
      const matches = txt.matchAll(/\bPart\s*([1-7])\b/gi);
      for (const m of matches) found.add(Number(m[1]));
    }
    const parts = Array.from(found).sort((a, b) => a - b);
    if (hasFullHint || parts.length === 7) {
      return { mode: 'full', parts: [1, 2, 3, 4, 5, 6, 7] };
    }
    return { mode: 'parts', parts };
  }

  function detectScoreFromPage() {
    const boxes = document.querySelectorAll('.result-score-box, .result-stats-item, .score, h2, h3');
    for (const el of boxes) {
      const txt = utils.sanitizeText(el.textContent || '');
      const m = /\b(\d{1,3}\s*\/\s*\d{2,3})\b/.exec(txt);
      if (m) return m[1].replace(/\s+/g, '');
    }
    return '';
  }

  function formatPartsBadge(mode, parts) {
    if (mode === 'full' || parts.length === 7) return 'Full Test';
    if (!parts || parts.length === 0) return 'Luyện tập';
    return `Part ${parts.join(', ')}`;
  }

  const urlInfo = parseStudy4ExamUrl(location.href);
  if (!urlInfo || typeof ns.createExamPadUI !== 'function') return;

  const detected = detectPartsFromPage();
  let currentMode = detected.mode;
  let currentParts = detected.parts;
  let attemptCount = 1;
  let saveTimer = null;

  const testTitle = detectTestTitle(urlInfo.testKey);
  const initialScore = detectScoreFromPage();

  const els = ns.createExamPadUI({
    testTitle,
    initialScore,
    onSaveTrigger: scheduleSave,
    onOpenLog: () => {
      chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS', payload: { hash: 'exams' } });
    },
  });

  function renderPartsPills() {
    els.partsRow.innerHTML = '';

    const fullBtn = document.createElement('button');
    fullBtn.type = 'button';
    fullBtn.className = `p-btn ${currentMode === 'full' ? 'active' : ''}`;
    fullBtn.textContent = 'Full';
    fullBtn.addEventListener('click', () => {
      currentMode = 'full';
      currentParts = [1, 2, 3, 4, 5, 6, 7];
      renderPartsPills();
      scheduleSave();
    });
    els.partsRow.appendChild(fullBtn);

    for (let p = 1; p <= 7; p += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = currentMode === 'parts' && currentParts.includes(p);
      btn.className = `p-btn ${active ? 'active' : ''}`;
      btn.textContent = `P${p}`;
      btn.addEventListener('click', () => {
        if (currentMode === 'full') {
          currentMode = 'parts';
          currentParts = [p];
        } else if (currentParts.includes(p)) {
          currentParts = currentParts.filter((x) => x !== p);
        } else {
          currentParts = [...currentParts, p].sort((a, b) => a - b);
          if (currentParts.length === 7) currentMode = 'full';
        }
        renderPartsPills();
        scheduleSave();
      });
      els.partsRow.appendChild(btn);
    }

    const label = formatPartsBadge(currentMode, currentParts);
    els.padSub.textContent = `${label} · Đã thi ${attemptCount} lần`;
    els.fabBtn.textContent = `📝 Note đề (${label})`;
  }

  async function persistNow() {
    els.saveStatus.textContent = 'Đang lưu...';
    const resp = await utils.sendMessage('EXAM_UPSERT_ATTEMPT', {
      testKey: urlInfo.testKey,
      testTitle,
      resultId: urlInfo.resultId,
      resultUrl: urlInfo.resultUrl,
      mode: currentMode,
      parts: currentParts,
      score: els.scoreInp.value.trim(),
      note: els.noteArea.value,
    });
    if (resp?.ok) {
      attemptCount = resp.test?.attempts?.length || attemptCount;
      els.padSub.textContent = `${formatPartsBadge(currentMode, currentParts)} · Đã thi ${attemptCount} lần`;
      els.saveStatus.textContent = '✓ Đã tự lưu (nhắc ôn sau 1 ngày)';
    } else {
      els.saveStatus.textContent = 'Lỗi khi lưu';
    }
  }

  function scheduleSave() {
    els.saveStatus.textContent = 'Đang soạn...';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persistNow, 500);
  }

  (async () => {
    const [logsResp, settingsData] = await Promise.all([
      utils.sendMessage('EXAM_GET_LOGS'),
      chrome.storage.sync.get('vdict_settings').catch(() => ({})),
    ]);
    const settings = { ...utils.DEFAULT_SETTINGS, ...(settingsData.vdict_settings || {}) };
    const existingTest = (logsResp?.logs || []).find((t) => t.testKey === urlInfo.testKey);
    const existingAttempt = existingTest?.attempts?.find(
      (a) => a.resultId === urlInfo.resultId || a.resultUrl === urlInfo.resultUrl
    );

    if (existingTest) attemptCount = existingTest.attempts.length;
    if (existingAttempt) {
      currentMode = existingAttempt.mode || currentMode;
      currentParts = Array.isArray(existingAttempt.parts) ? existingAttempt.parts : currentParts;
      els.scoreInp.value = existingAttempt.score || initialScore;
      els.noteArea.value = existingAttempt.note || '';
      els.saveStatus.textContent = '✓ Đã tải ghi chú cũ';
    } else if (settings.autoLogStudy4Exams) {
      await persistNow();
    }
    renderPartsPills();
  })();
})();
