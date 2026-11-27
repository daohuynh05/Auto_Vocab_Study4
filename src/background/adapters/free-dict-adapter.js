import { CACHE_LIMITS, ERROR_CODES } from '../../shared/constants.js';
import { BaseDictionaryAdapter, createDictionaryEntry, DictionaryError } from './base-adapter.js';

export class FreeDictAdapter extends BaseDictionaryAdapter {
  constructor() {
    super('free_dictionary', 'Free Dictionary API (EN)');
  }

  async lookup(word, options = {}) {
    const timeoutMs = options.timeoutMs || CACHE_LIMITS.DEFAULT_TIMEOUT_MS;
    const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response;
    try {
      response = await fetch(url, {
        method: 'GET',
        credentials: 'omit',
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') {
        throw new DictionaryError(
          ERROR_CODES.TIMEOUT,
          `Free Dictionary API quá thời gian (${timeoutMs}ms).`,
          { adapter: this.name, detail: `Timeout ${timeoutMs}ms`, retryable: true }
        );
      }
      throw new DictionaryError(
        ERROR_CODES.NETWORK_ERROR,
        'Không thể kết nối tới Free Dictionary API.',
        { adapter: this.name, detail: err?.message || 'Network error', retryable: true }
      );
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 404) {
      throw new DictionaryError(
        ERROR_CODES.NOT_FOUND,
        `Không tìm thấy từ "${word}" trên Free Dictionary API.`,
        { adapter: this.name, status: 404, detail: 'HTTP 404', retryable: false }
      );
    }

    if (!response.ok) {
      throw new DictionaryError(
        ERROR_CODES.HTTP_STATUS_ERROR,
        `Free Dictionary API lỗi HTTP ${response.status}.`,
        {
          adapter: this.name,
          status: response.status,
          detail: `HTTP ${response.status}`,
          retryable: response.status >= 500,
        }
      );
    }

    let data;
    try {
      data = await response.json();
    } catch (err) {
      throw new DictionaryError(
        ERROR_CODES.PARSE_ERROR,
        'Free Dictionary API trả về JSON không hợp lệ.',
        { adapter: this.name, status: 200, detail: err?.message || 'Invalid JSON' }
      );
    }

    if (!Array.isArray(data) || data.length === 0) {
      throw new DictionaryError(
        ERROR_CODES.NOT_FOUND,
        `Không tìm thấy từ "${word}" trên Free Dictionary API.`,
        { adapter: this.name, status: 200, detail: 'Empty array response' }
      );
    }

    const first = data[0];
    const phoneticObj = (first.phonetics || []).find((p) => p.text) || {};
    const audioObj = (first.phonetics || []).find((p) => p.audio) || {};
    const pos = [];
    const definitions = [];
    const examples = [];

    for (const meaning of first.meanings || []) {
      if (meaning.partOfSpeech) pos.push(meaning.partOfSpeech);
      for (const def of (meaning.definitions || []).slice(0, 3)) {
        if (def.definition) definitions.push(def.definition);
        if (def.example) examples.push({ en: def.example, vi: '' });
      }
    }

    if (definitions.length === 0) {
      throw new DictionaryError(
        ERROR_CODES.PARSE_ERROR,
        'Free Dictionary API không có mục định nghĩa hợp lệ.',
        { adapter: this.name, status: 200, detail: 'No definitions extracted' }
      );
    }

    return createDictionaryEntry({
      word: first.word || word,
      phonetic: first.phonetic || phoneticObj.text || '',
      audioUrl: audioObj.audio || '',
      pos,
      definitions,
      examples,
      note: 'Nguồn dự phòng Anh - Anh (Free Dictionary API)',
      source: this.name,
    });
  }
}
