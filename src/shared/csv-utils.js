import { CSV_HEADERS } from './constants.js';
import { buildCsvNote, formatBilingualExample, sanitizeText } from './text-utils.js';

const UTF8_BOM = '\uFEFF';

export function escapeCsvCell(value) {
  const str = value == null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function entryToSixColumnRow(entry, noteFormat = 'pos_and_note') {
  const word = sanitizeText(entry.word || '');
  const definitions = Array.isArray(entry.definitions)
    ? entry.definitions.map(sanitizeText).filter(Boolean).join('; ')
    : sanitizeText(entry.definitions || '');

  const rawExamples = Array.isArray(entry.examples) ? entry.examples : [];
  const ex1 = formatBilingualExample(rawExamples[0] || '');
  const ex2 = formatBilingualExample(rawExamples[1] || '');
  const phonetic = sanitizeText(entry.phonetic || '');
  const note = buildCsvNote(entry, noteFormat);

  return [word, definitions, ex1, ex2, phonetic, note];
}

export function buildSixColumnCsv(entries, options = {}) {
  const { noteFormat = 'pos_and_note', includeBom = true } = options;
  const rows = [CSV_HEADERS.map(escapeCsvCell).join(',')];

  if (Array.isArray(entries)) {
    for (const entry of entries) {
      if (!entry || !entry.word) continue;
      const cols = entryToSixColumnRow(entry, noteFormat);
      rows.push(cols.map(escapeCsvCell).join(','));
    }
  }

  const content = rows.join('\r\n');
  return includeBom ? `${UTF8_BOM}${content}` : content;
}

export function createCsvFilename(prefix = 'study4-vocab') {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    '-',
    pad(now.getHours()),
    pad(now.getMinutes()),
  ].join('');
  return `${prefix}-${stamp}.csv`;
}

export function triggerCsvDownload(entries, options = {}) {
  const csv = buildSixColumnCsv(entries, options);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = options.filename || createCsvFilename();
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
