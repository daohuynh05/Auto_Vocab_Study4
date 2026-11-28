import { MSG } from '../shared/constants.js';
import { entryToSixColumnRow, triggerCsvDownload } from '../shared/csv-utils.js';
import { sendRuntimeMessage } from '../shared/messaging.js';
import { getHistory } from '../shared/storage.js';

export function createHistoryController({ getSettingsRef, onListsReloaded }) {
  const filterInput = document.getElementById('filterInput');
  const historyTbody = document.getElementById('historyTbody');
  const historyMeta = document.getElementById('historyMeta');
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const exportJsonBtn = document.getElementById('exportJsonBtn');
  const importJsonInput = document.getElementById('importJsonInput');
  const clearHistoryBtn = document.getElementById('clearHistoryBtn');
  const pillBtns = document.querySelectorAll('.pill-btn');
  const countPendingEl = document.getElementById('countPending');
  const countSyncedEl = document.getElementById('countSynced');
  const countAllEl = document.getElementById('countAll');
  const selectAllCheckbox = document.getElementById('selectAllCheckbox');
  const batchBar = document.getElementById('batchBar');
  const selectedCountText = document.getElementById('selectedCountText');
  const batchModeSelect = document.getElementById('batchModeSelect');
  const batchListSelect = document.getElementById('batchListSelect');
  const batchNewListInput = document.getElementById('batchNewListInput');
  const batchStatusText = document.getElementById('batchStatusText');
  const batchPushBtn = document.getElementById('batchPushBtn');

  let allHistory = [];
  let activeFilter = 'pending';
  const selectedIds = new Set();

  function updateCounts() {
    const pending = allHistory.filter((i) => !i.syncedToStudy4).length;
    const synced = allHistory.length - pending;
    countPendingEl.textContent = String(pending);
    countSyncedEl.textContent = String(synced);
    countAllEl.textContent = String(allHistory.length);
  }

  function getFiltered() {
    const q = filterInput.value.trim().toLowerCase();
    return allHistory.filter((item) => {
      if (activeFilter === 'pending' && item.syncedToStudy4) return false;
      if (activeFilter === 'synced' && !item.syncedToStudy4) return false;
      if (!q) return true;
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

  function syncBatchBar() {
    const validSelected = allHistory.filter((i) => selectedIds.has(i.id));
    if (validSelected.length > 0) {
      batchBar.classList.remove('hidden');
      selectedCountText.textContent = `Đã chọn ${validSelected.length} từ`;
      batchPushBtn.textContent = `⚡ Đẩy ${validSelected.length} từ lên Study4`;
    } else {
      batchBar.classList.add('hidden');
    }
  }

  function attachInlineEdit(td, item, field) {
    td.classList.add('editable-cell');
    td.title = 'Click để sửa nhanh';
    td.addEventListener('click', () => {
      if (td.querySelector('input')) return;
      const currentVal = field === 'definitions'
        ? (item.definitions || []).join('; ')
        : (item.note || '');
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'inline-edit-input';
      input.value = currentVal;
      td.textContent = '';
      td.appendChild(input);
      input.focus();

      const commit = async () => {
        const nextVal = input.value.trim();
        const patch = field === 'definitions'
          ? { definitions: nextVal.split(/[;\n]+/).map((s) => s.trim()).filter(Boolean) }
          : { note: nextVal };
        const resp = await sendRuntimeMessage(MSG.UPDATE_HISTORY_ITEM, {
          id: item.id,
          word: item.word,
          patch,
        });
        if (resp?.ok && resp.item) {
          const idx = allHistory.findIndex((x) => x.id === item.id);
          if (idx >= 0) allHistory[idx] = resp.item;
        }
        render();
      };

      input.addEventListener('blur', commit);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') input.blur();
        if (e.key === 'Escape') render();
      });
    });
  }

  function render() {
    updateCounts();
    const filtered = getFiltered();
    historyMeta.textContent = `Hiển thị ${filtered.length} / ${allHistory.length} từ vựng (CSV chuẩn 6 cột: Từ mới | Định Nghĩa | Ví dụ 1 | Ví dụ 2 | Phiên Âm | Ghi Chú)`;
    historyTbody.innerHTML = '';

    selectAllCheckbox.checked =
      filtered.length > 0 && filtered.every((item) => selectedIds.has(item.id));

    if (filtered.length === 0) {
      const msg = activeFilter === 'pending'
        ? 'Không có từ nào đang chờ đẩy lên Study4. Bấm "☆ Lưu tạm" khi tra từ để gom vào đây!'
        : 'Chưa có từ vựng nào khớp bộ lọc.';
      historyTbody.innerHTML = `<tr><td colspan="8" class="empty-row">${msg}</td></tr>`;
      syncBatchBar();
      return;
    }

    const noteFormat = getSettingsRef()?.csvNoteFormat || 'pos_and_note';

    for (const item of filtered) {
      const cols = entryToSixColumnRow(item, noteFormat);
      const tr = document.createElement('tr');

      const cbTd = document.createElement('td');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = selectedIds.has(item.id);
      cb.addEventListener('change', () => {
        if (cb.checked) selectedIds.add(item.id);
        else selectedIds.delete(item.id);
        syncBatchBar();
      });
      cbTd.appendChild(cb);
      tr.appendChild(cbTd);

      cols.forEach((val, idx) => {
        const td = document.createElement('td');
        if (idx === 0) {
          td.className = 'cell-word';
          const wordDiv = document.createElement('div');
          wordDiv.textContent = val;
          const tag = document.createElement('span');
          tag.className = item.syncedToStudy4 ? 'sync-tag is-synced' : 'sync-tag is-pending';
          tag.textContent = item.syncedToStudy4
            ? `✓ Đã đẩy${item.study4ListName ? ` (${item.study4ListName})` : ''}`
            : 'Chờ đẩy S4';
          td.append(wordDiv, tag);
        } else {
          if (idx === 4) td.className = 'cell-ipa';
          td.textContent = val;
          if (idx === 1) attachInlineEdit(td, item, 'definitions');
          if (idx === 5) attachInlineEdit(td, item, 'note');
        }
        tr.appendChild(td);
      });

      const actTd = document.createElement('td');
      actTd.className = 'row-actions';

      const s4Btn = document.createElement('button');
      s4Btn.className = 'mini-btn';
      s4Btn.textContent = '⚡ S4';
      s4Btn.title = 'Lưu thẳng lên Study4';
      s4Btn.addEventListener('click', async () => {
        s4Btn.disabled = true;
        const resp = await sendRuntimeMessage(MSG.STUDY4_DIRECT_SAVE, {
          entry: item,
          termListId: batchListSelect.value || getSettingsRef()?.study4DefaultListId || '',
        });
        s4Btn.disabled = false;
        if (resp?.ok) {
          allHistory = await getHistory();
          selectedIds.delete(item.id);
          render();
        } else {
          batchStatusText.textContent = resp?.error?.message || 'Lỗi lưu S4';
        }
      });

      const delBtn = document.createElement('button');
      delBtn.className = 'mini-btn del';
      delBtn.textContent = 'Xóa';
      delBtn.addEventListener('click', async () => {
        const resp = await sendRuntimeMessage(MSG.DELETE_HISTORY_ITEM, { id: item.id, word: item.word });
        if (resp?.ok) {
          allHistory = resp.items;
          selectedIds.delete(item.id);
          render();
        }
      });

      actTd.append(s4Btn, delBtn);
      tr.appendChild(actTd);
      historyTbody.appendChild(tr);
    }

    syncBatchBar();
  }

  function populateBatchLists(lists, defaultListId) {
    batchListSelect.innerHTML = '';
    if (!Array.isArray(lists) || lists.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Chưa tải được List Study4';
      batchListSelect.appendChild(opt);
      return;
    }
    for (const l of lists) {
      const opt = document.createElement('option');
      opt.value = l.id;
      opt.textContent = l.name;
      batchListSelect.appendChild(opt);
    }
    if (defaultListId && lists.some((l) => l.id === defaultListId)) {
      batchListSelect.value = defaultListId;
    }
  }

  pillBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      pillBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeFilter = btn.dataset.filter;
      selectedIds.clear();
      render();
    });
  });

  selectAllCheckbox.addEventListener('change', () => {
    const filtered = getFiltered();
    if (selectAllCheckbox.checked) {
      filtered.forEach((i) => selectedIds.add(i.id));
    } else {
      filtered.forEach((i) => selectedIds.delete(i.id));
    }
    render();
  });

  batchModeSelect.addEventListener('change', () => {
    const isNew = batchModeSelect.value === 'new';
    batchListSelect.classList.toggle('hidden', isNew);
    batchNewListInput.classList.toggle('hidden', !isNew);
    if (isNew) batchNewListInput.focus();
  });

  batchPushBtn.addEventListener('click', async () => {
    const entries = allHistory.filter((i) => selectedIds.has(i.id));
    if (entries.length === 0) return;

    const isNew = batchModeSelect.value === 'new';
    const newListTitle = isNew ? batchNewListInput.value.trim() : '';
    if (isNew && !newListTitle) {
      batchStatusText.textContent = 'Hãy nhập tên List mới!';
      batchNewListInput.focus();
      return;
    }

    batchPushBtn.disabled = true;
    batchStatusText.textContent = `Đang đẩy ${entries.length} từ lên Study4...`;

    const resp = await sendRuntimeMessage(
      MSG.STUDY4_BATCH_SAVE,
      {
        entries,
        termListId: isNew ? '' : batchListSelect.value,
        newListTitle,
      },
      120000
    );

    batchPushBtn.disabled = false;
    allHistory = await getHistory();
    selectedIds.clear();

    if (resp?.ok) {
      batchStatusText.textContent = `✓ Đã đẩy thành công ${resp.succeededCount}/${resp.total} từ vào "${resp.listName}"!`;
      if (isNew) {
        batchNewListInput.value = '';
        onListsReloaded?.();
      }
    } else if (resp?.partial) {
      batchStatusText.textContent = `Đã đẩy ${resp.succeededCount}/${resp.total} từ (${resp.failedCount} từ lỗi).`;
    } else {
      batchStatusText.textContent = `✕ ${resp?.error?.message || 'Đẩy hàng loạt thất bại.'}`;
    }

    render();
  });

  filterInput.addEventListener('input', render);

  exportCsvBtn.addEventListener('click', () => {
    const rows = getFiltered();
    if (rows.length === 0) return;
    triggerCsvDownload(rows, { noteFormat: getSettingsRef()?.csvNoteFormat || 'pos_and_note' });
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
      const parsed = JSON.parse(await file.text());
      const items = Array.isArray(parsed) ? parsed : parsed.items;
      const resp = await sendRuntimeMessage(MSG.IMPORT_HISTORY, { items });
      if (resp?.ok) {
        allHistory = await getHistory();
        render();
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
    selectedIds.clear();
    render();
  });

  return {
    setHistory(items) {
      allHistory = Array.isArray(items) ? items : [];
      // Default to 'all' tab if there are no pending items yet
      const hasPending = allHistory.some((i) => !i.syncedToStudy4);
      activeFilter = hasPending ? 'pending' : 'all';
      pillBtns.forEach((b) => b.classList.toggle('active', b.dataset.filter === activeFilter));
      if (hasPending) {
        allHistory.filter((i) => !i.syncedToStudy4).forEach((i) => selectedIds.add(i.id));
      }
      render();
    },
    populateBatchLists,
    render,
  };
}
