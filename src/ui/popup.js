import { MSG } from '../shared/constants.js';
import { triggerCsvDownload } from '../shared/csv-utils.js';
import { isAttemptDue, summarizeTestAttempts } from '../shared/exam-storage.js';
import { sendRuntimeMessage } from '../shared/messaging.js';
import { getHistory, getSettings, saveSettings } from '../shared/storage.js';
import { formatBilingualExample, formatStudy4CopyTemplate } from '../shared/text-utils.js';

const searchInput = document.getElementById('searchInput');
const searchBtn = document.getElementById('searchBtn');
const resultBox = document.getElementById('resultBox');
const triggerModeSelect = document.getElementById('triggerModeSelect');
const study4ListSelect = document.getElementById('study4ListSelect');
const refreshListsBtn = document.getElementById('refreshListsBtn');
const study4AutoToggle = document.getElementById('study4AutoToggle');
const domainLabel = document.getElementById('domainLabel');
const toggleDomainBtn = document.getElementById('toggleDomainBtn');
const recentList = document.getElementById('recentList');
const openOptionsBtn = document.getElementById('openOptionsBtn');
const exportCsvQuickBtn = document.getElementById('exportCsvQuickBtn');
const pendingBar = document.getElementById('pendingBar');
const pendingText = document.getElementById('pendingText');
const quickPushPendingBtn = document.getElementById('quickPushPendingBtn');
const reviewPendingBtn = document.getElementById('reviewPendingBtn');
const tabDictBtn = document.getElementById('tabDictBtn');
const tabExamBtn = document.getElementById('tabExamBtn');
const dictView = document.getElementById('dictView');
const examView = document.getElementById('examView');
const dueBadge = document.getElementById('dueBadge');
const examDueSection = document.getElementById('examDueSection');
const examList = document.getElementById('examList');
const openExamLogBtn = document.getElementById('openExamLogBtn');

let currentSettings = null;
let activeHostname = '';
let pendingItems = [];

async function init() {
  currentSettings = await getSettings();
  triggerModeSelect.value = currentSettings.triggerMode;
  study4AutoToggle.checked = Boolean(currentSettings.study4AutoFillModal);

  await Promise.all([
    initCurrentTabDomain(),
    loadStudy4Lists(false),
    renderRecent(),
    renderExamSummary(),
  ]);
  searchInput.focus();
}

async function renderExamSummary() {
  const resp = await sendRuntimeMessage(MSG.EXAM_GET_LOGS);
  const logs = resp?.logs || [];
  const dueItems = [];
  for (const test of logs) {
    for (const att of test.attempts || []) {
      if (isAttemptDue(att)) dueItems.push({ test, att });
    }
  }

  if (dueItems.length > 0) {
    dueBadge.textContent = String(dueItems.length);
    dueBadge.classList.remove('hidden');
    examDueSection.classList.remove('hidden');
    examDueSection.innerHTML = `<div class="exam-due-title">🔔 Cần ôn lại hôm nay (${dueItems.length})</div>`;
    for (const { test, att } of dueItems.slice(0, 3)) {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px;';
      const lbl = document.createElement('span');
      lbl.textContent = `${test.testTitle} (${att.partsLabel})`;
      lbl.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;';
      const doneBtn = document.createElement('button');
      doneBtn.className = 'btn-ghost';
      doneBtn.textContent = '✓ Đã ôn';
      doneBtn.addEventListener('click', async () => {
        await sendRuntimeMessage(MSG.EXAM_MARK_REVIEWED, {
          testKey: test.testKey,
          resultId: att.resultId,
        });
        renderExamSummary();
      });
      const openBtn = document.createElement('button');
      openBtn.className = 'btn-ghost';
      openBtn.textContent = '↗';
      openBtn.title = 'Mở lại bài làm';
      openBtn.addEventListener('click', () => chrome.tabs.create({ url: att.resultUrl }));
      row.append(lbl, openBtn, doneBtn);
      examDueSection.appendChild(row);
    }
  } else {
    dueBadge.classList.add('hidden');
    examDueSection.classList.add('hidden');
  }

  examList.innerHTML = '';
  if (logs.length === 0) {
    examList.innerHTML = '<div class="empty">Chưa có nhật ký đề thi Study4 nào. Mở trang kết quả bài thi trên Study4 để tự lưu!</div>';
    return;
  }

  for (const test of logs.slice(0, 5)) {
    const summary = summarizeTestAttempts(test.attempts);
    const latest = test.attempts[0];
    const card = document.createElement('div');
    card.className = 'exam-card';

    const title = document.createElement('div');
    title.className = 'exam-card-title';
    title.textContent = `${test.testTitle} (${summary.total} lần)`;

    const chips = document.createElement('div');
    chips.className = 'exam-chips';
    for (const c of summary.chips) {
      const span = document.createElement('span');
      span.className = 'exam-chip';
      span.textContent = c;
      chips.appendChild(span);
    }

    card.append(title, chips);
    if (latest?.note) {
      const note = document.createElement('div');
      note.className = 'exam-note-preview';
      note.textContent = latest.note;
      card.appendChild(note);
    }

    const actions = document.createElement('div');
    actions.className = 'exam-card-actions';
    if (latest?.resultUrl) {
      const linkBtn = document.createElement('button');
      linkBtn.className = 'btn-ghost';
      linkBtn.textContent = 'Mở bài gần nhất ↗';
      linkBtn.addEventListener('click', () => chrome.tabs.create({ url: latest.resultUrl }));
      actions.appendChild(linkBtn);
    }
    card.appendChild(actions);
    examList.appendChild(card);
  }
}

async function loadStudy4Lists(forceRefresh = false) {
  study4ListSelect.innerHTML = '<option value="">Đang tải...</option>';
  const resp = await sendRuntimeMessage(MSG.STUDY4_GET_LISTS, { forceRefresh });
  study4ListSelect.innerHTML = '';

  if (!resp?.ok || !Array.isArray(resp.lists) || resp.lists.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = resp?.error?.code === 'AUTH_REQUIRED' ? 'Chưa đăng nhập Study4' : 'Không tải được list';
    study4ListSelect.appendChild(opt);
    return;
  }

  for (const list of resp.lists) {
    const opt = document.createElement('option');
    opt.value = list.id;
    opt.textContent = list.name;
    study4ListSelect.appendChild(opt);
  }

  const savedId = currentSettings.study4DefaultListId;
  if (savedId && resp.lists.some((l) => l.id === savedId)) {
    study4ListSelect.value = savedId;
  } else {
    study4ListSelect.value = resp.lists[0].id;
    currentSettings = await saveSettings({ study4DefaultListId: resp.lists[0].id });
  }
}

async function initCurrentTabDomain() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.url && /^https?:\/\//i.test(tab.url)) {
      activeHostname = new URL(tab.url).hostname.toLowerCase();
      domainLabel.textContent = activeHostname;
      toggleDomainBtn.disabled = false;
      syncDomainButton();
    } else {
      domainLabel.textContent = 'Trang hệ thống Chrome';
      toggleDomainBtn.textContent = 'Không áp dụng';
      toggleDomainBtn.disabled = true;
    }
  } catch {
    toggleDomainBtn.disabled = true;
  }
}

function syncDomainButton() {
  const isDisabled = (currentSettings.disabledDomains || []).includes(activeHostname);
  toggleDomainBtn.textContent = isDisabled ? 'Bật lại trên trang này' : 'Tắt trên trang này';
}

async function renderRecent() {
  const history = await getHistory();
  pendingItems = history.filter((item) => !item.syncedToStudy4);

  if (pendingItems.length > 0) {
    pendingBar.classList.remove('hidden');
    pendingText.textContent = `📦 ${pendingItems.length} từ chờ đẩy S4`;
  } else {
    pendingBar.classList.add('hidden');
  }

  recentList.innerHTML = '';
  if (history.length === 0) {
    recentList.innerHTML = '<div class="empty">Chưa có từ nào trong lịch sử.</div>';
    return;
  }
  for (const item of history.slice(0, 8)) {
    const row = document.createElement('div');
    row.className = 'recent-item';
    const w = document.createElement('span');
    w.className = 'recent-word';
    w.textContent = item.word;
    const d = document.createElement('span');
    d.className = 'recent-def';
    d.textContent = (item.definitions || []).join('; ');
    row.append(w, d);
    row.addEventListener('click', () => {
      searchInput.value = item.word;
      doLookup(item.word);
    });
    recentList.appendChild(row);
  }
}

async function doLookup(rawWord) {
  const word = (rawWord || '').trim();
  if (!word) return;

  resultBox.classList.remove('hidden');
  resultBox.innerHTML = '<div class="empty">Đang tra VDict...</div>';

  const resp = await sendRuntimeMessage(MSG.LOOKUP_WORD, { word });
  if (resp?.ok && resp.entry) {
    renderResult(resp.entry);
    renderRecent();
  } else {
    renderError(resp?.error);
  }
}

function renderResult(entry) {
  resultBox.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'res-head';
  const w = document.createElement('span');
  w.className = 'res-word';
  w.textContent = entry.word;
  head.appendChild(w);

  if (entry.phonetic) {
    const ipa = document.createElement('span');
    ipa.className = 'res-ipa';
    ipa.textContent = entry.phonetic;
    head.appendChild(ipa);
  }

  for (const p of (entry.pos || []).slice(0, 3)) {
    const b = document.createElement('span');
    b.className = 'res-badge';
    b.textContent = p;
    head.appendChild(b);
  }
  resultBox.appendChild(head);

  for (const def of (entry.definitions || []).slice(0, 3)) {
    const d = document.createElement('div');
    d.className = 'res-def';
    d.textContent = `• ${def}`;
    resultBox.appendChild(d);
  }

  for (const ex of (entry.examples || []).slice(0, 2)) {
    const e = document.createElement('div');
    e.className = 'res-ex';
    e.textContent = `↳ ${formatBilingualExample(ex)}`;
    resultBox.appendChild(e);
  }

  const actions = document.createElement('div');
  actions.className = 'res-actions';

  const copyBtn = document.createElement('button');
  copyBtn.className = 'btn-ghost';
  copyBtn.textContent = '📋 Copy mẫu S4';
  copyBtn.addEventListener('click', async () => {
    await navigator.clipboard.writeText(formatStudy4CopyTemplate(entry));
    copyBtn.textContent = '✓ Đã copy';
    setTimeout(() => (copyBtn.textContent = '📋 Copy mẫu S4'), 1200);
  });

  const saveBtn = document.createElement('button');
  saveBtn.className = 'btn-ghost';
  saveBtn.textContent = '☆ Lưu';
  saveBtn.addEventListener('click', async () => {
    const res = await sendRuntimeMessage(MSG.SAVE_HISTORY, { entry });
    if (res?.ok) {
      saveBtn.textContent = '★ Đã lưu';
      renderRecent();
    }
  });

  const s4Btn = document.createElement('button');
  s4Btn.className = 'btn-primary';
  s4Btn.style.padding = '4px 8px';
  s4Btn.style.fontSize = '11px';
  s4Btn.textContent = '⚡ Lưu thẳng S4';
  s4Btn.addEventListener('click', async () => {
    s4Btn.disabled = true;
    s4Btn.textContent = 'Đang lưu...';
    const res = await sendRuntimeMessage(MSG.STUDY4_DIRECT_SAVE, {
      entry,
      termListId: study4ListSelect.value || currentSettings.study4DefaultListId || '',
    });
    s4Btn.disabled = false;
    if (res?.ok) {
      s4Btn.textContent = `✓ Đã lưu #${res.id}`;
      renderRecent();
    } else {
      s4Btn.textContent = res?.error?.code === 'AUTH_REQUIRED' ? 'Cần đăng nhập S4' : 'Lỗi lưu S4';
    }
  });

  actions.append(copyBtn, saveBtn, s4Btn);
  resultBox.appendChild(actions);
}

function renderError(error) {
  resultBox.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'err-box';
  box.textContent = `[${error?.code || 'ERROR'}] ${error?.message || 'Tra từ thất bại.'}`;

  if (Array.isArray(error?.suggestions) && error.suggestions.length > 0) {
    const row = document.createElement('div');
    row.style.marginTop = '6px';
    row.style.display = 'flex';
    row.style.gap = '6px';
    for (const s of error.suggestions) {
      const btn = document.createElement('button');
      btn.className = 'btn-ghost';
      btn.textContent = `Thử: ${s}`;
      btn.addEventListener('click', () => {
        searchInput.value = s;
        doLookup(s);
      });
      row.appendChild(btn);
    }
    box.appendChild(row);
  }
  resultBox.appendChild(box);
}

searchBtn.addEventListener('click', () => doLookup(searchInput.value));
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') doLookup(searchInput.value);
});

triggerModeSelect.addEventListener('change', async () => {
  currentSettings = await saveSettings({ triggerMode: triggerModeSelect.value });
});

study4ListSelect.addEventListener('change', async () => {
  if (study4ListSelect.value) {
    currentSettings = await saveSettings({ study4DefaultListId: study4ListSelect.value });
  }
});

refreshListsBtn.addEventListener('click', () => loadStudy4Lists(true));

study4AutoToggle.addEventListener('change', async () => {
  currentSettings = await saveSettings({ study4AutoFillModal: study4AutoToggle.checked });
});

toggleDomainBtn.addEventListener('click', async () => {
  if (!activeHostname) return;
  const set = new Set(currentSettings.disabledDomains || []);
  if (set.has(activeHostname)) set.delete(activeHostname);
  else set.add(activeHostname);
  currentSettings = await saveSettings({ disabledDomains: Array.from(set) });
  syncDomainButton();
});

tabDictBtn.addEventListener('click', () => {
  tabDictBtn.classList.add('active');
  tabExamBtn.classList.remove('active');
  dictView.classList.remove('hidden');
  examView.classList.add('hidden');
});

tabExamBtn.addEventListener('click', () => {
  tabExamBtn.classList.add('active');
  tabDictBtn.classList.remove('active');
  examView.classList.remove('hidden');
  dictView.classList.add('hidden');
});

openExamLogBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('src/ui/options.html#exams') });
});

openOptionsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());
reviewPendingBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());

quickPushPendingBtn.addEventListener('click', async () => {
  if (pendingItems.length === 0) return;
  quickPushPendingBtn.disabled = true;
  quickPushPendingBtn.textContent = `Đang đẩy (${pendingItems.length})...`;
  const resp = await sendRuntimeMessage(
    MSG.STUDY4_BATCH_SAVE,
    {
      entries: pendingItems,
      termListId: study4ListSelect.value || currentSettings.study4DefaultListId || '',
    },
    60000
  );
  quickPushPendingBtn.disabled = false;
  if (resp?.ok) {
    quickPushPendingBtn.textContent = '✓ Xong!';
    await renderRecent();
  } else {
    pendingText.textContent = resp?.error?.message || `Đẩy ${resp?.succeededCount || 0}/${pendingItems.length} từ`;
    quickPushPendingBtn.textContent = '⚡ Thử lại';
    await renderRecent();
  }
});

exportCsvQuickBtn.addEventListener('click', async () => {
  const history = await getHistory();
  if (history.length === 0) return;
  triggerCsvDownload(history, { noteFormat: currentSettings.csvNoteFormat });
});

init();
