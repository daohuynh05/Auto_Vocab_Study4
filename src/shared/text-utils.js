import { POS_MAP } from './constants.js';

const SMART_QUOTES_RE = /[\u2018\u2019\u201A\u201B]/g;
const SMART_DOUBLE_QUOTES_RE = /[\u201C\u201D\u201E\u201F]/g;
const EDGE_PUNCT_RE = /^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g;
const MULTI_SPACE_RE = /\s+/g;

export function sanitizeText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\u00A0/g, ' ')
    .replace(SMART_QUOTES_RE, "'")
    .replace(SMART_DOUBLE_QUOTES_RE, '"')
    .replace(MULTI_SPACE_RE, ' ')
    .trim();
}

export const MAX_QUERY_LENGTH = 500;

export function normalizeQuery(raw) {
  const base = sanitizeText(raw);
  if (!base || base.length > MAX_QUERY_LENGTH) return '';
  if (!/[a-zA-Z]/.test(base)) return '';

  const roughWords = base.split(/\s+/).filter(Boolean);
  const cleaned = roughWords.length <= 2
    ? base.replace(EDGE_PUNCT_RE, '').trim()
    : base.replace(/^[^a-zA-Z0-9"'(]+|[^a-zA-Z0-9.?!)"']+$/g, '').trim();

  if (!cleaned || cleaned.length > MAX_QUERY_LENGTH || !/[a-zA-Z]/.test(cleaned)) return '';
  return cleaned;
}

export function classifyQuery(raw) {
  const query = normalizeQuery(raw);
  if (!query) return 'invalid';
  const words = query.split(/\s+/).filter(Boolean);
  const hasSentencePunct = /[.?!,;:]/.test(query);
  if (words.length >= 3 || query.length > 35 || hasSentencePunct) {
    return words.length >= 6 || /[.?!]$/.test(query) ? 'sentence' : 'phrase';
  }
  return 'word';
}

export function normalizeCacheKey(word) {
  return normalizeQuery(word).toLowerCase();
}

export function normalizePos(rawPos) {
  const key = sanitizeText(rawPos).toLowerCase();
  if (!key) return '';
  if (POS_MAP[key]) return POS_MAP[key];
  for (const [k, v] of Object.entries(POS_MAP)) {
    if (key.includes(k)) return v;
  }
  return rawPos.trim().toUpperCase().slice(0, 10);
}

export function formatBilingualExample(example) {
  if (!example) return '';
  if (typeof example === 'string') return sanitizeText(example);
  const en = sanitizeText(example.en || '');
  const vi = sanitizeText(example.vi || '');
  if (en && vi) return `${en} — ${vi}`;
  return en || vi;
}

export function formatStudy4Examples(examples, maxCount = 10) {
  if (!Array.isArray(examples)) return '';
  return examples
    .map(formatBilingualExample)
    .filter(Boolean)
    .slice(0, maxCount)
    .join('\n');
}

export function formatStudy4CopyTemplate(entry) {
  const posText = Array.isArray(entry.pos) ? entry.pos.join(', ') : (entry.pos || '');
  const defText = Array.isArray(entry.definitions)
    ? entry.definitions.join('; ')
    : (entry.definitions || '');
  const examples = Array.isArray(entry.examples)
    ? entry.examples.map(formatBilingualExample).filter(Boolean).slice(0, 10)
    : [];

  const lines = [
    `Từ mới: ${entry.word || ''}`,
    `Định nghĩa: ${defText}`,
  ];
  if (posText) lines.push(`Loại từ: ${posText}`);
  if (entry.phonetic) lines.push(`Phiên âm: ${entry.phonetic}`);
  if (examples.length > 0) {
    lines.push('Ví dụ:');
    examples.forEach((ex) => lines.push(`- ${ex}`));
  }
  if (entry.note) lines.push(`Ghi chú: ${entry.note}`);
  return lines.join('\n');
}

export function suggestBaseForms(word) {
  const lower = normalizeQuery(word).toLowerCase();
  if (!lower || lower.includes(' ') || lower.length < 4) return [];

  const candidates = new Set();
  if (lower.endsWith('ies') && lower.length > 4) {
    candidates.add(lower.slice(0, -3) + 'y');
  }
  if (lower.endsWith('ied') && lower.length > 4) {
    candidates.add(lower.slice(0, -3) + 'y');
  }
  if (lower.endsWith('es') && lower.length > 4) {
    candidates.add(lower.slice(0, -2));
    candidates.add(lower.slice(0, -1));
  } else if (lower.endsWith('s') && !lower.endsWith('ss')) {
    candidates.add(lower.slice(0, -1));
  }
  if (lower.endsWith('ing') && lower.length > 5) {
    const stem = lower.slice(0, -3);
    candidates.add(stem);
    candidates.add(stem + 'e');
    if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      candidates.add(stem.slice(0, -1));
    }
  }
  if (lower.endsWith('ed') && lower.length > 4) {
    const stem = lower.slice(0, -2);
    candidates.add(stem);
    candidates.add(stem + 'e');
    if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      candidates.add(stem.slice(0, -1));
    }
  }
  if (lower.endsWith('er') && lower.length > 4) {
    candidates.add(lower.slice(0, -2));
    candidates.add(lower.slice(0, -1));
  }
  if (lower.endsWith('est') && lower.length > 5) {
    candidates.add(lower.slice(0, -3));
    candidates.add(lower.slice(0, -2));
  }

  candidates.delete(lower);
  return Array.from(candidates).filter((c) => c.length >= 2).slice(0, 3);
}

export function buildCsvNote(entry, noteFormat = 'pos_and_note') {
  const posText = Array.isArray(entry.pos)
    ? entry.pos.filter(Boolean).join(', ')
    : sanitizeText(entry.pos || '');
  const noteText = sanitizeText(entry.note || '');

  if (noteFormat === 'note_only') return noteText;
  if (noteFormat === 'pos_only') return posText;

  if (posText && noteText) return `[${posText}] ${noteText}`;
  if (posText) return `[${posText}]`;
  return noteText;
}
