(() => {
  const ns = (window.__VDICT_EXT__ = window.__VDICT_EXT__ || {});
  const UI_STORAGE_KEY = 'vdict_exam_pad_ui';

  const DEFAULT_UI = {
    left: 16,
    top: null, // null = bottom-left default
    width: 350,
    height: 330,
    compact: false,
  };

  function clamp(val, min, max) {
    return Math.min(Math.max(val, min), Math.max(min, max));
  }

  function createExamPadUI({ testTitle, initialScore, onSaveTrigger, onOpenLog }) {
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
          position: fixed; z-index: 2147483641;
          min-width: 270px; min-height: 190px;
          max-width: calc(100vw - 16px); max-height: calc(100vh - 16px);
          background: #fff; border: 1px solid #cbd5e1; border-radius: 12px;
          box-shadow: 0 14px 36px rgba(15,23,42,.22);
          display: none; flex-direction: column;
          resize: both; overflow: hidden;
        }
        .pad.open { display: flex; }
        .hdr {
          display: flex; align-items: center; justify-content: space-between; gap: 6px;
          padding: 8px 10px; background: #f8fafc; border-bottom: 1px solid #e2e8f0;
          cursor: grab; user-select: none; flex-shrink: 0;
        }
        .hdr:active { cursor: grabbing; }
        .hdr-left { min-width: 0; flex: 1; }
        .title { font-weight: 700; font-size: 12.5px; color: #0f172a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .sub { font-size: 11px; color: #64748b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .hdr-btns { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
        .hdr-btn {
          border: 1px solid #e2e8f0; background: #fff; color: #334155;
          border-radius: 6px; padding: 2px 6px; font-size: 11px; font-weight: 600; cursor: pointer;
        }
        .hdr-btn:hover { background: #f1f5f9; }
        .close { border: none; background: transparent; font-size: 18px; color: #64748b; cursor: pointer; padding: 0 4px; line-height: 1; }
        .close:hover { color: #0f172a; }
        .body {
          padding: 8px 10px; display: flex; flex-direction: column; gap: 7px;
          flex: 1; min-height: 0;
        }
        .extras { display: flex; flex-direction: column; gap: 7px; flex-shrink: 0; }
        .pad.is-compact .extras { display: none; }
        .pad.is-compact .sub { display: none; }
        .parts-row { display: flex; flex-wrap: wrap; gap: 4px; }
        .p-btn {
          border: 1px solid #cbd5e1; background: #fff; color: #334155;
          padding: 3px 7px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer;
        }
        .p-btn.active { background: #2563eb; border-color: #2563eb; color: #fff; }
        .meta-row { display: flex; gap: 6px; align-items: center; }
        .score-inp {
          width: 110px; padding: 4px 8px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 12px;
        }
        .tpl-btn {
          border: 1px dashed #2563eb; background: #eff6ff; color: #1d4ed8;
          padding: 4px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer;
        }
        textarea {
          width: 100%; flex: 1; min-height: 80px; padding: 8px; border: 1px solid #cbd5e1;
          border-radius: 8px; font-family: inherit; font-size: 12.5px; resize: none; line-height: 1.45;
        }
        textarea:focus { outline: none; border-color: #2563eb; }
        .ftr {
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
          padding: 6px 10px; background: #f8fafc; border-top: 1px solid #e2e8f0;
          font-size: 11px; flex-shrink: 0;
        }
        .status { color: #15803d; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .link { border: none; background: none; color: #2563eb; font-weight: 600; cursor: pointer; font-size: 11px; white-space: nowrap; }
      </style>
      <button type="button" class="fab" id="fabBtn">📝 Note đề này</button>
      <div class="pad" id="padEl">
        <div class="hdr" id="dragHdr" title="Kéo để di chuyển khung Note">
          <div class="hdr-left">
            <div class="title" id="padTitle"></div>
            <div class="sub" id="padSub"></div>
          </div>
          <div class="hdr-btns">
            <button type="button" class="hdr-btn" id="compactBtn" title="Ẩn/hiện phần chọn Part & điểm">Gọn</button>
            <button type="button" class="close" id="closeBtn" title="Đóng">×</button>
          </div>
        </div>
        <div class="body">
          <div class="extras">
            <div class="parts-row" id="partsRow"></div>
            <div class="meta-row">
              <input type="text" class="score-inp" id="scoreInp" placeholder="Điểm (VD: 42/50)" />
              <button type="button" class="tpl-btn" id="tplBtn">+ Mẫu lỗi sai</button>
            </div>
          </div>
          <textarea id="noteArea" placeholder="Ghi chú lỗi sai, bẫy ngữ pháp, từ hay nhầm trong bài này để ôn lại..."></textarea>
        </div>
        <div class="ftr">
          <span class="status" id="saveStatus">Đã sẵn sàng</span>
          <button type="button" class="link" id="openLogBtn">Nhật ký ↗</button>
        </div>
      </div>
    `;
    document.documentElement.appendChild(host);

    const els = {
      fabBtn: shadow.getElementById('fabBtn'),
      padEl: shadow.getElementById('padEl'),
      dragHdr: shadow.getElementById('dragHdr'),
      padTitle: shadow.getElementById('padTitle'),
      padSub: shadow.getElementById('padSub'),
      compactBtn: shadow.getElementById('compactBtn'),
      closeBtn: shadow.getElementById('closeBtn'),
      partsRow: shadow.getElementById('partsRow'),
      scoreInp: shadow.getElementById('scoreInp'),
      tplBtn: shadow.getElementById('tplBtn'),
      noteArea: shadow.getElementById('noteArea'),
      saveStatus: shadow.getElementById('saveStatus'),
      openLogBtn: shadow.getElementById('openLogBtn'),
    };

    els.padTitle.textContent = testTitle;
    els.scoreInp.value = initialScore || '';

    let uiState = { ...DEFAULT_UI };
    let padOpen = false;
    let persistUiTimer = null;

    function saveUiState() {
      clearTimeout(persistUiTimer);
      persistUiTimer = setTimeout(() => {
        chrome.storage.local.set({ [UI_STORAGE_KEY]: uiState }).catch(() => {});
      }, 200);
    }

    function applyUiState() {
      const w = clamp(uiState.width || DEFAULT_UI.width, 270, window.innerWidth - 16);
      const h = clamp(uiState.height || DEFAULT_UI.height, 190, window.innerHeight - 16);
      const defaultTop = Math.max(8, window.innerHeight - h - 58);
      const left = clamp(uiState.left ?? DEFAULT_UI.left, 8, window.innerWidth - w - 8);
      const top = clamp(uiState.top ?? defaultTop, 8, window.innerHeight - h - 8);

      els.padEl.style.width = `${Math.round(w)}px`;
      els.padEl.style.height = `${Math.round(h)}px`;
      els.padEl.style.left = `${Math.round(left)}px`;
      els.padEl.style.top = `${Math.round(top)}px`;

      els.padEl.classList.toggle('is-compact', Boolean(uiState.compact));
      els.compactBtn.textContent = uiState.compact ? 'Mở rộng' : 'Gọn';
    }

    // Load persisted layout
    chrome.storage.local.get(UI_STORAGE_KEY).then((data) => {
      if (data?.[UI_STORAGE_KEY]) {
        uiState = { ...DEFAULT_UI, ...data[UI_STORAGE_KEY] };
      }
      applyUiState();
    }).catch(() => applyUiState());

    // Drag & Drop via Header
    let dragStart = null;
    els.dragHdr.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const rect = els.padEl.getBoundingClientRect();
      dragStart = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origLeft: rect.left,
        origTop: rect.top,
      };
      els.dragHdr.setPointerCapture(e.pointerId);
    });

    els.dragHdr.addEventListener('pointermove', (e) => {
      if (!dragStart) return;
      const rect = els.padEl.getBoundingClientRect();
      const nextLeft = clamp(dragStart.origLeft + (e.clientX - dragStart.startX), 8, window.innerWidth - rect.width - 8);
      const nextTop = clamp(dragStart.origTop + (e.clientY - dragStart.startY), 8, window.innerHeight - rect.height - 8);
      els.padEl.style.left = `${Math.round(nextLeft)}px`;
      els.padEl.style.top = `${Math.round(nextTop)}px`;
      uiState.left = Math.round(nextLeft);
      uiState.top = Math.round(nextTop);
    });

    const endDrag = () => {
      if (!dragStart) return;
      dragStart = null;
      saveUiState();
    };
    els.dragHdr.addEventListener('pointerup', endDrag);
    els.dragHdr.addEventListener('pointercancel', endDrag);

    // Persist resize via ResizeObserver
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => {
        if (!padOpen) return;
        const rect = els.padEl.getBoundingClientRect();
        if (rect.width >= 270 && rect.height >= 190) {
          uiState.width = Math.round(rect.width);
          uiState.height = Math.round(rect.height);
          saveUiState();
        }
      }).observe(els.padEl);
    }

    // Re-clamp on window resize
    window.addEventListener('resize', () => {
      if (padOpen) applyUiState();
    }, { passive: true });

    els.compactBtn.addEventListener('click', () => {
      uiState.compact = !uiState.compact;
      applyUiState();
      saveUiState();
    });

    els.fabBtn.addEventListener('click', () => {
      padOpen = !padOpen;
      els.padEl.classList.toggle('open', padOpen);
      if (padOpen) {
        applyUiState();
        els.noteArea.focus();
      }
    });

    els.closeBtn.addEventListener('click', () => {
      padOpen = false;
      els.padEl.classList.remove('open');
    });

    els.scoreInp.addEventListener('input', onSaveTrigger);
    els.noteArea.addEventListener('input', onSaveTrigger);
    els.tplBtn.addEventListener('click', () => {
      const prefix = els.noteArea.value && !els.noteArea.value.endsWith('\n') ? '\n' : '';
      els.noteArea.value += `${prefix}- Câu : Sai vì ... → Nhớ: `;
      els.noteArea.focus();
      onSaveTrigger();
    });
    els.openLogBtn.addEventListener('click', onOpenLog);

    return els;
  }

  ns.createExamPadUI = createExamPadUI;
})();
