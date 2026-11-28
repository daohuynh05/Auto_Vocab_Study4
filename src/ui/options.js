import { MSG } from '../shared/constants.js';
import { entryToSixColumnRow, triggerCsvDownload } from '../shared/csv-utils.js';
import { sendRuntimeMessage } from '../shared/messaging.js';
import { getGeminiApiKey, getHistory, getSettings, saveGeminiApiKey, saveSettings } from '../shared/storage.js';

const tabBtns = document.querySelectorAll('.tab-btn');
const historyPanel = document.getElementById('tab-history');
const settingsPanel = document.getElementById('tab-settings');
const filterInput = document.getElementById('filterInput');
const historyTbody = document.getElementById('historyTbody');
const historyMeta = document.getElementById('historyMeta');
const exportCsvBtn = document.getElementById('exportCsvBtn');
const exportJsonBtn = document.getElementById('exportJsonBtn');
const importJsonInput = document.getElementById('importJsonInput');
const clearHistoryBtn = document.getElementById('clearHistoryBtn');
const settingsForm = document.getElementById('settingsForm');
const cacheStatsText = document.getElementById('cacheStatsText');
const clearCacheBtn = document.getElementById('clearCacheBtn');
const study4DefaultListSelect = document.getElementById('study4DefaultListSelect');
const refreshStudy4ListsBtn = document.getElementById('refreshStudy4ListsBtn');
const geminiApiKeyInput = document.getElementById('geminiApiKeyInput');
const toggleKeyVisBtn = document.getElementById('toggleKeyVisBtn');
const testGeminiKeyBtn = document.getElementById('testGeminiKeyBtn');
const geminiTestStatus = document.getElementById('geminiTestStatus');
const saveStatus = document.getElementById('saveStatus');

let allHistory = [];
let currentSettings = null;

tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    tabBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const target = btn.dataset.tab;
    historyPanel.classList.toggle('hidden', target !== 'history');
    settingsPanel.classList.toggle('hidden', target !== 'settings');
  });
});

function getFilteredHistory() {
  const q = filterInput.value.trim().toLowerCase();
  if (!q) return allHistory;
  return allHistory.filter((item) => {
    const hay = [
      item.word,
      (item.definitions || []).join(' '),
      item.phonetic,
      item.note,
      (item.pos || []).join(' '),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

function renderHistoryTable() {
  const filtered = getFilteredHistory();
  historyMeta.textContent = `Hiển thị ${filtered.length} / ${allHistory.length} từ vựng (CSV chuẩn 6 cột: Từ mới | Định Nghĩa | Ví dụ 1 | Ví dụ 2 | Phiên Âm | Ghi Chú)`;
  historyTbody.innerHTML = '';

  if (filtered.length === 0) {
    historyTbody.innerHTML = '<tr><td colspan="7" class="empty-row">Chưa có từ vựng nào khớp bộ lọc.</td></tr>';
    return;
  }

  const noteFormat = currentSettings?.csvNoteFormat || 'pos_and_note';

  for (const item of filtered) {
    const cols = entryToSixColumnRow(item, noteFormat);
    const tr = document.createElement('tr');

    cols.forEach((val, idx) => {
      const td = document.createElement('td');
      if (idx === 0) td.className = 'cell-word';
      if (idx === 4) td.className = 'cell-ipa';
      td.textContent = val;
      tr.appendChild(td);
    });

    const actTd = document.createElement('td');
    actTd.className = 'row-actions';

    const s4Btn = document.createElement('button');
    s4Btn.className = 'mini-btn';
    s4Btn.textContent = '⚡ S4';
    s4Btn.title = 'Gửi sang Study4';
    s4Btn.addEventListener('click', async () => {
      await sendRuntimeMessage(MSG.STUDY4_SEND_DRAFT, { draft: item, focusTab: true });
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'mini-btn del';
    delBtn.textContent = 'Xóa';
    delBtn.addEventListener('click', async () => {
      const resp = await sendRuntimeMessage(MSG.DELETE_HISTORY_ITEM, { id: item.id, word: item.word });
      if (resp?.ok) {
        allHistory = resp.items;
        renderHistoryTable();
      }
    });

    actTd.append(s4Btn, delBtn);
    tr.appendChild(actTd);
    historyTbody.appendChild(tr);
  }
}

function populateSettingsForm(settings) {
  settingsForm.elements.triggerMode.value = settings.triggerMode;
  settingsForm.elements.modifierKey.value = settings.modifierKey;
  settingsForm.elements.hoverPrefetch.checked = Boolean(settings.hoverPrefetch);
  settingsForm.elements.enableOnInputs.checked = Boolean(settings.enableOnInputs);
  settingsForm.elements.study4AutoFillModal.checked = Boolean(settings.study4AutoFillModal);
  settingsForm.elements.autoSaveHistory.checked = Boolean(settings.autoSaveHistory);
  settingsForm.elements.csvNoteFormat.value = settings.csvNoteFormat;
  settingsForm.elements.ttsAccent.value = settings.ttsAccent;
  settingsForm.elements.geminiModel.value = settings.geminiModel || 'gemini-2.5-flash';
  settingsForm.elements.enableGeminiForPhrases.checked = Boolean(settings.enableGeminiForPhrases);
  settingsForm.elements.enableGeminiFallback.checked = Boolean(settings.enableGeminiFallback);
  settingsForm.elements.enableFallbackAdapter.checked = Boolean(settings.enableFallbackAdapter);
  settingsForm.elements.cacheTtlDays.value = settings.cacheTtlDays || 7;
  settingsForm.elements.disabledDomains.value = (settings.disabledDomains || []).join('\n');
}

async function refreshStats() {
  const stats = await sendRuntimeMessage(MSG.GET_STATS);
  cacheStatsText.textContent = `Đang cache: ${stats?.cacheCount ?? 0} từ`;
}

async function loadStudy4Lists(forceRefresh = false) {
  study4DefaultListSelect.innerHTML = '<option value="">Đang tải...</option>';
  const resp = await sendRuntimeMessage(MSG.STUDY4_GET_LISTS, { forceRefresh });
  study4DefaultListSelect.innerHTML = '';

  if (!resp?.ok || !Array.isArray(resp.lists) || resp.lists.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = resp?.error?.code === 'AUTH_REQUIRED' ? 'Chưa đăng nhập Study4 trên Chrome' : 'Không tải được danh sách';
    study4DefaultListSelect.appendChild(opt);
    return;
  }

  for (const list of resp.lists) {
    const opt = document.createElement('option');
    opt.value = list.id;
    opt.textContent = list.name;
    study4DefaultListSelect.appendChild(opt);
  }
  if (currentSettings.study4DefaultListId) {
    study4DefaultListSelect.value = currentSettings.study4DefaultListId;
  }
}

async function init() {
  const [settings, history, geminiKey] = await Promise.all([
    getSettings(),
    getHistory(),
    getGeminiApiKey(),
  ]);
  currentSettings = settings;
  allHistory = history;
  geminiApiKeyInput.value = geminiKey || '';
  populateSettingsForm(currentSettings);
  renderHistoryTable();
  await Promise.all([refreshStats(), loadStudy4Lists(false)]);
}

filterInput.addEventListener('input', renderHistoryTable);

exportCsvBtn.addEventListener('click', () => {
  const rows = getFilteredHistory();
  if (rows.length === 0) return;
  triggerCsvDownload(rows, { noteFormat: currentSettings.csvNoteFormat });
});

exportJsonBtn.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(allHistory, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vdict-study4-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

importJsonInput.addEventListener('change', async () => {
  const file = importJsonInput.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const items = Array.isArray(parsed) ? parsed : parsed.items;
    const resp = await sendRuntimeMessage(MSG.IMPORT_HISTORY, { items });
    if (resp?.ok) {
      allHistory = await getHistory();
      renderHistoryTable();
      historyMeta.textContent = `Đã khôi phục ${resp.imported} từ (tổng ${resp.total} từ).`;
    }
  } catch {
    historyMeta.textContent = 'File JSON backup không hợp lệ.';
  } finally {
    importJsonInput.value = '';
  }
});

clearHistoryBtn.addEventListener('click', async () => {
  if (!confirm('Xóa toàn bộ lịch sử từ vựng? (Nên Backup JSON trước khi xóa)')) return;
  await sendRuntimeMessage(MSG.CLEAR_HISTORY);
  allHistory = [];
  renderHistoryTable();
});

settingsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = settingsForm.elements;
  const disabledDomains = fd.disabledDomains.value
    .split(/\r?\n/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  currentSettings = await saveSettings({
    triggerMode: fd.triggerMode.value,
    modifierKey: fd.modifierKey.value,
    hoverPrefetch: fd.hoverPrefetch.checked,
    enableOnInputs: fd.enableOnInputs.checked,
    study4AutoFillModal: fd.study4AutoFillModal.checked,
    study4DefaultListId: study4DefaultListSelect.value || currentSettings.study4DefaultListId || '',
    autoSaveHistory: fd.autoSaveHistory.checked,
    csvNoteFormat: fd.csvNoteFormat.value,
    ttsAccent: fd.ttsAccent.value,
    geminiModel: fd.geminiModel.value,
    enableGeminiForPhrases: fd.enableGeminiForPhrases.checked,
    enableGeminiFallback: fd.enableGeminiFallback.checked,
    enableFallbackAdapter: fd.enableFallbackAdapter.checked,
    cacheTtlDays: Math.max(1, Math.min(60, Number(fd.cacheTtlDays.value) || 7)),
    disabledDomains,
  });

  await saveGeminiApiKey(geminiApiKeyInput.value);

  renderHistoryTable();
  saveStatus.textContent = '✓ Đã lưu cài đặt!';
  setTimeout(() => (saveStatus.textContent = ''), 2000);
});

toggleKeyVisBtn.addEventListener('click', () => {
  geminiApiKeyInput.type = geminiApiKeyInput.type === 'password' ? 'text' : 'password';
});

testGeminiKeyBtn.addEventListener('click', async () => {
  const key = geminiApiKeyInput.value.trim();
  if (!key) {
    geminiTestStatus.style.display = 'block';
    geminiTestStatus.style.color = '#b91c1c';
    geminiTestStatus.textContent = 'Hãy nhập Gemini API Key trước khi kiểm tra.';
    return;
  }
  testGeminiKeyBtn.disabled = true;
  testGeminiKeyBtn.textContent = 'Đang thử...';
  geminiTestStatus.style.display = 'block';
  geminiTestStatus.style.color = '#475569';
  geminiTestStatus.textContent = 'Đang kết nối tới Gemini...';

  const resp = await sendRuntimeMessage(MSG.GEMINI_TEST_KEY, {
    apiKey: key,
    model: settingsForm.elements.geminiModel.value,
  });
  testGeminiKeyBtn.disabled = false;
  testGeminiKeyBtn.textContent = 'Test Key';

  if (resp?.ok) {
    geminiTestStatus.style.color = '#15803d';
    geminiTestStatus.textContent = `✓ Kết nối thành công! (Thử dịch "in light of" → ${resp.sample})`;
  } else {
    geminiTestStatus.style.color = '#b91c1c';
    geminiTestStatus.textContent = `✕ [${resp?.error?.code || 'ERROR'}] ${resp?.error?.message || 'Kiểm tra thất bại.'}`;
  }
});

refreshStudy4ListsBtn.addEventListener('click', () => loadStudy4Lists(true));

clearCacheBtn.addEventListener('click', async () => {
  await sendRuntimeMessage(MSG.CLEAR_CACHE);
  await refreshStats();
  saveStatus.textContent = '✓ Đã xóa bộ nhớ đệm cache.';
  setTimeout(() => (saveStatus.textContent = ''), 2000);
});

init();
