import { MSG } from '../shared/constants.js';
import { isAttemptDue, summarizeTestAttempts } from '../shared/exam-storage.js';
import { sendRuntimeMessage } from '../shared/messaging.js';

function formatDateTime(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatReviewBadge(att) {
  if (att.mastered) return { text: '✓ Đã nắm vững', cls: 'is-done' };
  if (isAttemptDue(att)) return { text: '🔔 Cần ôn hôm nay', cls: 'is-due' };
  if (att.nextReviewAt) {
    const days = Math.max(1, Math.ceil((att.nextReviewAt - Date.now()) / (24 * 60 * 60 * 1000)));
    return { text: `Ôn lại sau ${days} ngày`, cls: '' };
  }
  return { text: '', cls: '' };
}

export function createExamsController() {
  const container = document.getElementById('examLogsContainer');
  const searchInput = document.getElementById('examSearchInput');
  const filterPills = document.querySelectorAll('[data-exam-filter]');
  const dueCountEl = document.getElementById('examDueCount');
  const allCountEl = document.getElementById('examAllCount');
  const exportBtn = document.getElementById('exportExamsJsonBtn');
  const importInput = document.getElementById('importExamsJsonInput');

  let allLogs = [];
  let activeFilter = 'all';

  function matchesFilter(test, att, query) {
    if (activeFilter === 'due' && !isAttemptDue(att)) return false;
    if (activeFilter === 'full' && att.mode !== 'full') return false;
    if (/^p([1-7])$/.test(activeFilter)) {
      const partNum = Number(activeFilter.slice(1));
      if (!Array.isArray(att.parts) || !att.parts.includes(partNum)) return false;
    }
    if (query) {
      const hay = `${test.testTitle} ${att.partsLabel} ${att.note || ''} ${att.score || ''}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  }

  function updateCounts() {
    let due = 0;
    for (const t of allLogs) {
      for (const a of t.attempts || []) {
        if (isAttemptDue(a)) due += 1;
      }
    }
    dueCountEl.textContent = String(due);
    allCountEl.textContent = String(allLogs.length);
  }

  function render() {
    updateCounts();
    const query = searchInput.value.trim().toLowerCase();
    container.innerHTML = '';

    const visibleGroups = [];
    for (const test of allLogs) {
      const matchedAttempts = (test.attempts || []).filter((att) => matchesFilter(test, att, query));
      if (matchedAttempts.length > 0) {
        visibleGroups.push({ test, attempts: matchedAttempts });
      }
    }

    if (visibleGroups.length === 0) {
      const emptyMsg = activeFilter === 'due'
        ? 'Tuyệt vời! Hôm nay chưa có bài thi nào đến hạn ôn lại.'
        : 'Chưa có nhật ký đề thi nào khớp bộ lọc. Hãy mở trang kết quả bài thi trên Study4 để tự động lưu!';
      container.innerHTML = `<div class="empty-row">${emptyMsg}</div>`;
      return;
    }

    for (const { test, attempts } of visibleGroups) {
      const summary = summarizeTestAttempts(test.attempts);
      const group = document.createElement('div');
      group.className = 'exam-group';

      const hdr = document.createElement('div');
      hdr.className = 'exam-group-hdr';

      const title = document.createElement('div');
      title.className = 'exam-group-title';
      title.textContent = `${test.testTitle} — ${summary.total} lần thi`;

      const chips = document.createElement('div');
      chips.className = 'exam-chips';
      for (const c of summary.chips) {
        const sp = document.createElement('span');
        sp.className = c.includes('Full') ? 'exam-chip is-full' : 'exam-chip';
        sp.textContent = c;
        chips.appendChild(sp);
      }

      hdr.append(title, chips);
      group.appendChild(hdr);

      for (const att of attempts) {
        const row = document.createElement('div');
        row.className = 'attempt-row';

        const top = document.createElement('div');
        top.className = 'attempt-top';

        const meta = document.createElement('div');
        meta.className = 'attempt-meta';

        const partBadge = document.createElement('span');
        partBadge.className = att.mode === 'full' ? 'exam-chip is-full' : 'exam-chip';
        partBadge.textContent = att.partsLabel;

        const reviewInfo = formatReviewBadge(att);
        const revBadge = document.createElement('span');
        revBadge.className = `exam-chip ${reviewInfo.cls}`.trim();
        revBadge.textContent = reviewInfo.text;

        const infoTxt = document.createElement('span');
        infoTxt.textContent = [
          att.score ? `Điểm: ${att.score}` : '',
          formatDateTime(att.savedAt),
          att.reviewStage > 0 ? `Đã ôn ${att.reviewStage} lần` : '',
        ]
          .filter(Boolean)
          .join(' · ');

        meta.append(partBadge, revBadge, infoTxt);

        const actions = document.createElement('div');
        actions.className = 'row-actions';

        const openLink = document.createElement('a');
        openLink.href = att.resultUrl;
        openLink.target = '_blank';
        openLink.rel = 'noopener';
        openLink.className = 'mini-btn';
        openLink.style.textDecoration = 'none';
        openLink.style.color = '#1d4ed8';
        openLink.textContent = 'Mở bài làm ↗';

        const reviewBtn = document.createElement('button');
        reviewBtn.type = 'button';
        reviewBtn.className = 'mini-btn';
        reviewBtn.textContent = att.mastered ? '↻ Ôn lại ngày mai' : '✓ Đã xem lại';
        reviewBtn.addEventListener('click', async () => {
          await sendRuntimeMessage(MSG.EXAM_MARK_REVIEWED, {
            testKey: test.testKey,
            resultId: att.resultId,
            resetToTomorrow: Boolean(att.mastered),
          });
          await reload();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'mini-btn del';
        delBtn.textContent = 'Xóa';
        delBtn.addEventListener('click', async () => {
          const resp = await sendRuntimeMessage(MSG.EXAM_DELETE_ATTEMPT, {
            testKey: test.testKey,
            resultId: att.resultId,
          });
          if (resp?.ok) {
            allLogs = resp.logs || [];
            render();
          }
        });

        actions.append(openLink, reviewBtn, delBtn);
        top.append(meta, actions);

        const noteBox = document.createElement('textarea');
        noteBox.className = 'attempt-note-box';
        noteBox.placeholder = 'Ghi chú lỗi sai, cấu trúc ngữ pháp cần nhớ của lần thi này...';
        noteBox.value = att.note || '';
        let saveT = null;
        noteBox.addEventListener('input', () => {
          clearTimeout(saveT);
          saveT = setTimeout(async () => {
            await sendRuntimeMessage(MSG.EXAM_UPSERT_ATTEMPT, {
              testKey: test.testKey,
              testTitle: test.testTitle,
              resultId: att.resultId,
              resultUrl: att.resultUrl,
              mode: att.mode,
              parts: att.parts,
              score: att.score,
              note: noteBox.value,
            });
            att.note = noteBox.value;
          }, 500);
        });

        row.append(top, noteBox);
        group.appendChild(row);
      }

      container.appendChild(group);
    }
  }

  async function reload() {
    const resp = await sendRuntimeMessage(MSG.EXAM_GET_LOGS);
    allLogs = resp?.logs || [];
    const hasDue = allLogs.some((t) => (t.attempts || []).some((a) => isAttemptDue(a)));
    if (activeFilter === 'due' && !hasDue) {
      activeFilter = 'all';
      filterPills.forEach((b) => b.classList.toggle('active', b.dataset.examFilter === activeFilter));
    }
    render();
  }

  filterPills.forEach((btn) => {
    btn.addEventListener('click', () => {
      filterPills.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeFilter = btn.dataset.examFilter;
      render();
    });
  });

  searchInput.addEventListener('input', render);

  exportBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(allLogs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `study4-exam-logs-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      await sendRuntimeMessage(MSG.EXAM_IMPORT_LOGS, { items: parsed });
      await reload();
    } finally {
      importInput.value = '';
    }
  });

  return {
    async init() {
      const resp = await sendRuntimeMessage(MSG.EXAM_GET_LOGS);
      allLogs = resp?.logs || [];
      const hasDue = allLogs.some((t) => (t.attempts || []).some((a) => isAttemptDue(a)));
      activeFilter = hasDue ? 'due' : 'all';
      filterPills.forEach((b) => b.classList.toggle('active', b.dataset.examFilter === activeFilter));
      render();
    },
    reload,
  };
}
