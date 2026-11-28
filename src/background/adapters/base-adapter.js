import { ERROR_CODES } from '../../shared/constants.js';
import { normalizePos, sanitizeText } from '../../shared/text-utils.js';

export class DictionaryError extends Error {
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'DictionaryError';
    this.code = code || ERROR_CODES.INTERNAL_ERROR;
    this.adapter = options.adapter || 'unknown';
    this.status = options.status ?? null;
    this.detail = options.detail || message;
    this.retryable = Boolean(options.retryable);
    this.attempts = Array.isArray(options.attempts) ? options.attempts : [];
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      adapter: this.adapter,
      status: this.status,
      detail: this.detail,
      attempts: this.attempts,
    };
  }
}

export function createDictionaryEntry(partial = {}) {
  const posList = Array.isArray(partial.pos)
    ? Array.from(new Set(partial.pos.map(normalizePos).filter(Boolean)))
    : [];

  const definitions = Array.isArray(partial.definitions)
    ? Array.from(new Set(partial.definitions.map(sanitizeText).filter(Boolean)))
    : [];

  const examples = Array.isArray(partial.examples)
    ? partial.examples
        .map((ex) => ({
          en: sanitizeText(ex?.en || ''),
          vi: sanitizeText(ex?.vi || ''),
        }))
        .filter((ex) => ex.en || ex.vi)
        .slice(0, 10)
    : [];

  const keyVocabulary = Array.isArray(partial.keyVocabulary)
    ? partial.keyVocabulary
        .map((kv) => ({
          term: sanitizeText(kv?.term || ''),
          meaning: sanitizeText(kv?.meaning || ''),
          pos: sanitizeText(kv?.pos || 'PHRASE').toUpperCase().slice(0, 12),
        }))
        .filter((kv) => kv.term && kv.meaning)
        .slice(0, 5)
    : [];

  return {
    word: sanitizeText(partial.word || ''),
    phonetic: sanitizeText(partial.phonetic || ''),
    audioUrl: sanitizeText(partial.audioUrl || ''),
    pos: posList,
    definitions,
    examples,
    keyVocabulary,
    queryType: partial.queryType || 'word',
    note: sanitizeText(partial.note || ''),
    source: partial.source || 'unknown',
    fetchedAt: partial.fetchedAt || Date.now(),
    rawError: partial.rawError || null,
  };
}

export class BaseDictionaryAdapter {
  constructor(name, displayName = name) {
    this.name = name;
    this.displayName = displayName;
  }

  async lookup(_word, _options = {}) {
    throw new DictionaryError(
      ERROR_CODES.INTERNAL_ERROR,
      `Adapter "${this.name}" chưa triển khai phương thức lookup()`,
      { adapter: this.name }
    );
  }
}
