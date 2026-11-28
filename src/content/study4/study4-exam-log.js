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
  if (!urlInfo) return; // Zero DOM / Zero CPU on non-result pages

  let currentMode = 'parts';
  let currentParts = [];
  let currentScore = '';
  let currentNote = '';
  let attemptCount = 1;
  let saveTimer = null;
  let padOpen = false;

  const detected = detectPartsFromPage();
  currentMode = detected.mode;
  currentParts = detected.parts;
  currentScore = detectScoreFromPage();
  const testTitle = detectTestTitle(urlInfo.testKey);

  // Mount isolated floating button + note pad in Shadow DOM (bottom-left, away from dictionary & Study4 UI)
  const host = document.createElement('div');
  host.id = 'vdict-s4-exam-log-host';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host { all: initial; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 13px; color: #0f172a; }
      * { box-sizing: border-box; }
      .fab {
        position: fixed; left: 16px; bottom: 16px; z-index: 2147483640;
        border: 1px solid #cbd5e1; background: #0f172a; color: #fff;
        padding: 8px 12px; border-radius: 999px; font-weight: 600; font-size: 12px;
        cursor: pointer; box-shadow: 0 6px 20px rgba(15,23,42,.24);
        display: flex; align-items: center; gap: 6px;
      }
      .fab:hover { background: #1e293b; }
      .pad {
        position: fixed; left: 16px; bottom: 58px; z-index: 2147483641;
        width: 340px; max-width: calc(100vw - 32px);
        background: #fff; border: 1px solid #cbd5e1; border-radius: 12px;
        box-shadow: 0 14px 36px rgba(15,23,42,.22); overflow: hidden;
        display: none; flex-direction: column;
      }
      .pad.open { display: flex; }
      .hdr {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        padding: 10px 12px; background: #f8fafc; border-bottom: 1px solid #e2e8f0;
      }
      .title { font-weight: 700; font-size: 13px; color: #0f172a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .sub { font-size: 11px; color: #64748b; }
      .close { border: none; background: transparent; font-size: 18px; color: #64748b; cursor: pointer; padding: 0 4px; }
      .body { padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
      .parts-row { display: flex; flex-wrap: wrap; gap: 4px; }
      .p-btn {
        border: 1px solid #cbd5e1; background: #fff; color: #334155;
        padding: 3px 7px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer;
      }
      .p-btn.active { background: #2563eb; border-color: #2563eb; color: #fff; }
      .meta-row { display: flex; gap: 6px; align-items: center; }
      .score-inp {
        width: 110px; padding: 5px 8px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 12px;
      }
      .tpl-btn {
        border: 1px dashed #2563eb; background: #eff6ff; color: #1d4ed8;
        padding: 4px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer;
      }
      textarea {
        width: 100%; min-height: 130px; padding: 8px; border: 1px solid #cbd5e1;
        border-radius: 8px; font-family: inherit; font-size: 12.5px; resize: vertical; line-height: 1.45;
      }
      textarea:focus { outline: none; border-color: #2563eb; }
      .ftr {
        display: flex; align-items: center; justify-content: space-between;
        padding: 8px 12px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 11px;
      }
      .status { color: #15803d; font-weight: 600; }
      .link { border: none; background: none; color: #2563eb; font-weight: 600; cursor: pointer; font-size: 11px; }
    </style>
    <button type="button" class="fab" id="fabBtn">📝 Note đề này</button>
    <div class="pad" id="padEl">
      <div class="hdr">
        <div style="min-width:0;">
          <div class="title" id="padTitle"></div>
          <div class="sub" id="padSub"></div>
        </div>
        <button type="button" class="close" id="closeBtn">×</button>
      </div>
      <div class="body">
        <div class="parts-row" id="partsRow"></div>
        <div class="meta-row">
          <input type="text" class="score-inp" id="scoreInp" placeholder="Điểm (VD: 42/50)" />
          <button type="button" class="tpl-btn" id="tplBtn">+ Mẫu lỗi sai</button>
        </div>
        <textarea id="noteArea" placeholder="Ghi chú lỗi sai, bẫy ngữ pháp, từ hay nhầm trong bài này để ôn lại..."></textarea>
      </div>
      <div class="ftr">
        <span class="status" id="saveStatus">Đã sẵn sàng</span>
        <button type="button" class="link" id="openLogBtn">Mở Nhật ký Đề thi ↗</button>
      </div>
    </div>
  `;
  document.documentElement.appendChild(host);

  const fabBtn = shadow.getElementById('fabBtn');
  const padEl = shadow.getElementById('padEl');
  const padTitle = shadow.getElementById('padTitle');
  const padSub = shadow.getElementById('padSub');
  const closeBtn = shadow.getElementById('closeBtn');
  const partsRow = shadow.getElementById('partsRow');
  const scoreInp = shadow.getElementById('scoreInp');
  const tplBtn = shadow.getElementById('tplBtn');
  const noteArea = shadow.getElementById('noteArea');
  const saveStatus = shadow.getElementById('saveStatus');
  const openLogBtn = shadow.getElementById('openLogBtn');

  padTitle.textContent = testTitle;
  scoreInp.value = currentScore;

  function renderPartsPills() {
    partsRow.innerHTML = '';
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
    partsRow.appendChild(fullBtn);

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
      partsRow.appendChild(btn);
    }

    const label = formatPartsBadge(currentMode, currentParts);
    padSub.textContent = `${label} · Đã thi ${attemptCount} lần`;
    fabBtn.textContent = `📝 Note đề (${label})`;
  }

  async function persistNow() {
    saveStatus.textContent = 'Đang lưu...';
    const resp = await utils.sendMessage('EXAM_UPSERT_ATTEMPT', {
      testKey: urlInfo.testKey,
      testTitle,
      resultId: urlInfo.resultId,
      resultUrl: urlInfo.resultUrl,
      mode: currentMode,
      parts: currentParts,
      score: scoreInp.value.trim(),
      note: noteArea.value,
    });
    if (resp?.ok) {
      attemptCount = resp.test?.attempts?.length || attemptCount;
      padSub.textContent = `${formatPartsBadge(currentMode, currentParts)} · Đã thi ${attemptCount} lần`;
      saveStatus.textContent = '✓ Đã tự lưu (nhắc ôn sau 1 ngày)';
    } else {
      saveStatus.textContent = 'Lỗi khi lưu';
    }
  }

  function scheduleSave() {
    saveStatus.textContent = 'Đang soạn...';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persistNow, 500);
  }

  fabBtn.addEventListener('click', () => {
    padOpen = !padOpen;
    padEl.classList.toggle('open', padOpen);
    if (padOpen) noteArea.focus();
  });
  closeBtn.addEventListener('click', () => {
    padOpen = false;
    padEl.classList.remove('open');
  });
  scoreInp.addEventListener('input', scheduleSave);
  noteArea.addEventListener('input', scheduleSave);
  tplBtn.addEventListener('click', () => {
    const prefix = noteArea.value && !noteArea.value.endsWith('\n') ? '\n' : '';
    noteArea.value += `${prefix}- Câu : Sai vì ... → Nhớ: `;
    noteArea.focus();
    scheduleSave();
  });
  openLogBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS', payload: { hash: 'exams' } });
  });

  // Load existing attempt data (if already saved before) and auto-log if enabled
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

    if (existingTest) {
      attemptCount = existingTest.attempts.length;
    }
    if (existingAttempt) {
      currentMode = existingAttempt.mode || currentMode;
      currentParts = Array.isArray(existingAttempt.parts) ? existingAttempt.parts : currentParts;
      currentScore = existingAttempt.score || currentScore;
      currentNote = existingAttempt.note || '';
      scoreInp.value = currentScore;
      noteArea.value = currentNote;
      saveStatus.textContent = '✓ Đã tải ghi chú cũ';
    } else if (settings.autoLogStudy4Exams) {
      await persistNow();
    }
    renderPartsPills();
  })();
})();
