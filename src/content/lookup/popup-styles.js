(() => {
  const ns = (window.__VDICT_EXT__ = window.__VDICT_EXT__ || {});

  ns.POPUP_STYLES = `
    :host {
      all: initial;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      font-size: 13px;
      line-height: 1.45;
    }
    * { box-sizing: border-box; }
    .vd-icon-btn {
      position: fixed;
      z-index: 2147483646;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      border: 1px solid rgba(37, 99, 235, 0.25);
      background: #2563eb;
      color: #ffffff;
      font-weight: 700;
      font-size: 13px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 4px 14px rgba(37, 99, 235, 0.35);
      transition: transform 0.12s ease, background 0.12s ease;
      user-select: none;
    }
    .vd-icon-btn:hover { transform: scale(1.08); background: #1d4ed8; }
    .vd-card {
      position: fixed;
      z-index: 2147483647;
      width: 368px;
      max-width: calc(100vw - 20px);
      max-height: 430px;
      display: flex;
      flex-direction: column;
      background: #ffffff;
      color: #0f172a;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      box-shadow: 0 14px 36px rgba(15, 23, 42, 0.2);
      overflow: hidden;
    }
    .vd-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 12px;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      cursor: grab;
      user-select: none;
    }
    .vd-header:active { cursor: grabbing; }
    .vd-title-wrap { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }
    .vd-word { font-size: 16px; font-weight: 700; color: #0f172a; word-break: break-word; }
    .vd-word.is-long { font-size: 13px; line-height: 1.35; }
    .vd-ipa { font-size: 12px; color: #475569; font-family: ui-monospace, SFMono-Regular, monospace; }
    .vd-badge {
      font-size: 10px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 999px;
      background: #dbeafe;
      color: #1d4ed8;
    }
    .vd-badge-ai {
      background: #f3e8ff;
      color: #7e22ce;
    }
    .vd-kv-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 8px;
      border-radius: 8px;
      background: #f5f3ff;
      border: 1px solid #ddd6fe;
    }
    .vd-kv-info { flex: 1; min-width: 0; }
    .vd-kv-term { font-weight: 700; color: #4c1d95; font-size: 12px; }
    .vd-kv-meaning { color: #334155; font-size: 12px; }
    .vd-kv-save {
      border: none;
      background: #2563eb;
      color: #ffffff;
      border-radius: 6px;
      padding: 4px 7px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .vd-kv-save:hover { background: #1d4ed8; }
    .vd-hdr-actions { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
    .vd-mini-btn {
      border: 1px solid #e2e8f0;
      background: #ffffff;
      color: #334155;
      border-radius: 6px;
      padding: 3px 6px;
      font-size: 11px;
      cursor: pointer;
    }
    .vd-mini-btn:hover { background: #f1f5f9; border-color: #cbd5e1; }
    .vd-close {
      border: none;
      background: transparent;
      color: #64748b;
      font-size: 18px;
      line-height: 1;
      padding: 2px 6px;
      cursor: pointer;
      border-radius: 6px;
    }
    .vd-close:hover { background: #e2e8f0; color: #0f172a; }
    .vd-body {
      padding: 10px 12px;
      overflow-y: auto;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .vd-sec-title {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #64748b;
      margin-bottom: 4px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .vd-list { display: flex; flex-direction: column; gap: 5px; }
    .vd-item {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      padding: 5px 7px;
      border-radius: 8px;
      border: 1px solid #f1f5f9;
      background: #f8fafc;
      cursor: pointer;
    }
    .vd-item:hover { border-color: #cbd5e1; }
    .vd-item input[type="checkbox"] { margin-top: 2px; accent-color: #2563eb; cursor: pointer; }
    .vd-item-text { flex: 1; min-width: 0; }
    .vd-ex-en { color: #0f172a; font-weight: 500; }
    .vd-ex-vi { color: #475569; font-size: 12px; margin-top: 1px; }
    .vd-copy-inline {
      border: none;
      background: transparent;
      color: #64748b;
      cursor: pointer;
      font-size: 12px;
      padding: 0 3px;
      flex-shrink: 0;
    }
    .vd-copy-inline:hover { color: #2563eb; }
    .vd-context-box {
      padding: 7px 9px;
      border-radius: 8px;
      background: #eff6ff;
      border: 1px dashed #93c5fd;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .vd-context-quote { font-size: 12px; color: #1e3a8a; font-style: italic; }
    .vd-note {
      font-size: 12px;
      color: #334155;
      background: #fefce8;
      border: 1px solid #fde68a;
      border-radius: 8px;
      padding: 6px 8px;
    }
    .vd-warn {
      font-size: 11px;
      color: #92400e;
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-radius: 6px;
      padding: 5px 7px;
    }
    .vd-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 8px 12px;
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
    }
    .vd-btn {
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #1e293b;
      border-radius: 7px;
      padding: 6px 9px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .vd-btn:hover { background: #f1f5f9; }
    .vd-btn-primary {
      background: #2563eb;
      border-color: #2563eb;
      color: #ffffff;
    }
    .vd-btn-primary:hover { background: #1d4ed8; }
    .vd-skeleton-line {
      height: 12px;
      border-radius: 6px;
      background: linear-gradient(90deg, #e2e8f0 25%, #f1f5f9 50%, #e2e8f0 75%);
      background-size: 200% 100%;
      animation: vd-shimmer 1.1s infinite;
    }
    @keyframes vd-shimmer {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }
    .vd-err-box {
      padding: 10px;
      border-radius: 8px;
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .vd-err-code {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 4px;
      background: #fee2e2;
      color: #b91c1c;
      font-family: ui-monospace, monospace;
    }
    .vd-suggestions { display: flex; flex-wrap: wrap; gap: 6px; }
    .vd-details { font-size: 11px; color: #7f1d1d; }
    .vd-details pre {
      margin: 4px 0 0;
      padding: 6px;
      background: #ffffff;
      border-radius: 6px;
      overflow-x: auto;
      font-size: 10px;
    }
  `;
})();
