import { MSG } from '../shared/constants.js';
import { sendRuntimeMessage } from '../shared/messaging.js';
import { getGeminiApiKey, getHistory, getSettings, saveGeminiApiKey, saveSettings } from '../shared/storage.js';
import { createExamsController } from './options-exams.js';
import { createHistoryController } from './options-history.js';

const tabBtns = document.querySelectorAll('.tab-btn');
const historyPanel = document.getElementById('tab-history');
const examsPanel = document.getElementById('tab-exams');
const settingsPanel = document.getElementById('tab-settings');
const settingsForm = document.getElementById('settingsForm');
const cacheStatsText = document.getElementById('cacheStatsText');
const clearCacheBtn = document.getElementById('clearCacheBtn');
const study4DefaultListSelect = document.getElementById('study4DefaultListSelect');
const refreshStudy4ListsBtn = document.getElementById('refreshStudy4ListsBtn');
const geminiApiKeyInput = document.getElementById('geminiApiKeyInput');
const toggleKeyVisBtn = document.getElementById('toggleKeyVisBtn');
const testGeminiKeyBtn = document.getElementById('testGeminiKeyBtn');
const loadModelsBtn = document.getElementById('loadModelsBtn');
const geminiModelSelect = document.getElementById('geminiModelSelect');
const geminiCustomModelInput = document.getElementById('geminiCustomModelInput');
const geminiTestStatus = document.getElementById('geminiTestStatus');

const DEFAULT_GEMINI_MODELS = [
  { id: 'gemini-3.8-flash', displayName: 'gemini-3.8-flash' },
  { id: 'gemini-3.6-flash', displayName: 'gemini-3.6-flash' },
  { id: 'gemini-3.5-flash-lite', displayName: 'gemini-3.5-flash-lite' },
  { id: 'gemini-2.5-flash', displayName: 'gemini-2.5-flash' },
];

function getActiveGeminiModel() {
  if (geminiModelSelect.value === '__custom__') {
    return geminiCustomModelInput.value.trim() || 'gemini-3.8-flash';
  }
  return geminiModelSelect.value || 'gemini-3.8-flash';
}

function renderGeminiModelOptions(models, selectedModel) {
  const list = Array.isArray(models) && models.length > 0 ? models : DEFAULT_GEMINI_MODELS;
  geminiModelSelect.innerHTML = '';
  for (const m of list) {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.id;
    geminiModelSelect.appendChild(opt);
  }
  const customOpt = document.createElement('option');
  customOpt.value = '__custom__';
  customOpt.textContent = '✏️ Tự nhập tên model khác...';
  geminiModelSelect.appendChild(customOpt);

  const target = selectedModel || 'gemini-3.8-flash';
  if (list.some((m) => m.id === target)) {
    geminiModelSelect.value = target;
    geminiCustomModelInput.classList.add('hidden');
  } else {
    geminiModelSelect.value = '__custom__';
    geminiCustomModelInput.value = target;
    geminiCustomModelInput.classList.remove('hidden');
  }
}
const saveStatus = document.getElementById('saveStatus');

let currentSettings = null;
let cachedGeminiModels = DEFAULT_GEMINI_MODELS;

const historyCtrl = createHistoryController({
  getSettingsRef: () => currentSettings,
  onListsReloaded: () => loadStudy4Lists(true),
});
const examsCtrl = createExamsController();

function switchTab(target) {
  tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === target));
  historyPanel.classList.toggle('hidden', target !== 'history');
  examsPanel.classList.toggle('hidden', target !== 'exams');
  settingsPanel.classList.toggle('hidden', target !== 'settings');
}

tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

function populateSettingsForm(settings) {
  settingsForm.elements.triggerMode.value = settings.triggerMode;
  settingsForm.elements.modifierKey.value = settings.modifierKey;
  settingsForm.elements.hoverPrefetch.checked = Boolean(settings.hoverPrefetch);
  settingsForm.elements.enableOnInputs.checked = Boolean(settings.enableOnInputs);
  settingsForm.elements.study4AutoFillModal.checked = Boolean(settings.study4AutoFillModal);
  settingsForm.elements.autoSaveHistory.checked = Boolean(settings.autoSaveHistory);
  settingsForm.elements.autoLogStudy4Exams.checked = Boolean(settings.autoLogStudy4Exams);
  settingsForm.elements.enableExamReminder.checked = Boolean(settings.enableExamReminder);
  settingsForm.elements.csvNoteFormat.value = settings.csvNoteFormat;
  settingsForm.elements.ttsAccent.value = settings.ttsAccent;
  renderGeminiModelOptions(cachedGeminiModels, settings.geminiModel || 'gemini-3.8-flash');
  settingsForm.elements.geminiFallbackModels.value =
    settings.geminiFallbackModels ?? 'gemini-3.6-flash, gemini-3.5-flash-lite';
  settingsForm.elements.enableGeminiForPhrases.checked = Boolean(settings.enableGeminiForPhrases);
  settingsForm.elements.enableGeminiFallback.checked = Boolean(settings.enableGeminiFallback);
  settingsForm.elements.enableGoogleTranslateSafetyNet.checked = Boolean(
    settings.enableGoogleTranslateSafetyNet ?? true
  );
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
    opt.textContent = resp?.error?.code === 'AUTH_REQUIRED'
      ? 'Chưa đăng nhập Study4 trên Chrome'
      : 'Không tải được danh sách';
    study4DefaultListSelect.appendChild(opt);
    historyCtrl.populateBatchLists([], '');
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
  historyCtrl.populateBatchLists(resp.lists, currentSettings.study4DefaultListId);
}

async function init() {
  const [settings, history, geminiKey, cachedData] = await Promise.all([
    getSettings(),
    getHistory(),
    getGeminiApiKey(),
    chrome.storage.local.get('vdict_gemini_models_cache').catch(() => ({})),
  ]);
  currentSettings = settings;
  if (Array.isArray(cachedData?.vdict_gemini_models_cache) && cachedData.vdict_gemini_models_cache.length > 0) {
    cachedGeminiModels = cachedData.vdict_gemini_models_cache;
  }
  geminiApiKeyInput.value = geminiKey || '';
  populateSettingsForm(currentSettings);
  historyCtrl.setHistory(history);
  if (location.hash === '#exams') switchTab('exams');
  await Promise.all([refreshStats(), loadStudy4Lists(false), examsCtrl.init()]);
}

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
    autoLogStudy4Exams: fd.autoLogStudy4Exams.checked,
    enableExamReminder: fd.enableExamReminder.checked,
    csvNoteFormat: fd.csvNoteFormat.value,
    ttsAccent: fd.ttsAccent.value,
    geminiModel: getActiveGeminiModel(),
    geminiFallbackModels: fd.geminiFallbackModels.value.trim(),
    enableGeminiForPhrases: fd.enableGeminiForPhrases.checked,
    enableGeminiFallback: fd.enableGeminiFallback.checked,
    enableGoogleTranslateSafetyNet: fd.enableGoogleTranslateSafetyNet.checked,
    enableFallbackAdapter: fd.enableFallbackAdapter.checked,
    cacheTtlDays: Math.max(1, Math.min(60, Number(fd.cacheTtlDays.value) || 7)),
    disabledDomains,
  });

  await saveGeminiApiKey(geminiApiKeyInput.value);
  historyCtrl.render();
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
    model: getActiveGeminiModel(),
    fallbackModels: settingsForm.elements.geminiFallbackModels.value.trim(),
  });
  testGeminiKeyBtn.disabled = false;
  testGeminiKeyBtn.textContent = 'Test Key';

  if (resp?.ok) {
    geminiTestStatus.style.color = '#15803d';
    geminiTestStatus.textContent = `✓ Kết nối thành công (${resp.modelUsed || 'gemini'})! Thử "in light of" → ${resp.sample}`;
  } else {
    geminiTestStatus.style.color = '#b91c1c';
    geminiTestStatus.textContent = `✕ [${resp?.error?.code || 'ERROR'}] ${resp?.error?.message || 'Kiểm tra thất bại.'}`;
  }
});

geminiModelSelect.addEventListener('change', () => {
  const isCustom = geminiModelSelect.value === '__custom__';
  geminiCustomModelInput.classList.toggle('hidden', !isCustom);
  if (isCustom) geminiCustomModelInput.focus();
});

loadModelsBtn.addEventListener('click', async () => {
  const key = geminiApiKeyInput.value.trim();
  if (!key) {
    geminiTestStatus.style.display = 'block';
    geminiTestStatus.style.color = '#b91c1c';
    geminiTestStatus.textContent = 'Hãy nhập Gemini API Key trước khi tải danh sách model.';
    return;
  }
  loadModelsBtn.disabled = true;
  loadModelsBtn.textContent = 'Đang tải...';
  geminiTestStatus.style.display = 'block';
  geminiTestStatus.style.color = '#475569';
  geminiTestStatus.textContent = 'Đang lấy danh sách model văn bản từ Google API...';

  const resp = await sendRuntimeMessage(MSG.GEMINI_LIST_MODELS, { apiKey: key });
  loadModelsBtn.disabled = false;
  loadModelsBtn.textContent = '↻ Tải Model';

  if (resp?.ok && Array.isArray(resp.models) && resp.models.length > 0) {
    cachedGeminiModels = resp.models;
    chrome.storage.local.set({ vdict_gemini_models_cache: resp.models }).catch(() => {});
    const prevModel = getActiveGeminiModel();
    const keepPrev = resp.models.some((m) => m.id === prevModel);
    renderGeminiModelOptions(resp.models, keepPrev ? prevModel : resp.models[0].id);
    geminiTestStatus.style.color = '#15803d';
    geminiTestStatus.textContent = `✓ Đã nạp ${resp.models.length} model văn bản vào ô chọn!`;
  } else {
    geminiTestStatus.style.color = '#b91c1c';
    geminiTestStatus.textContent = `✕ Không tải được model: ${resp?.error?.message || 'Lỗi kết nối.'}`;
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
