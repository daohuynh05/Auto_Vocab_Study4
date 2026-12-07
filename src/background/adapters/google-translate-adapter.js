import { CACHE_LIMITS, ERROR_CODES } from '../../shared/constants.js';
import { sanitizeText } from '../../shared/text-utils.js';
import { BaseDictionaryAdapter, createDictionaryEntry, DictionaryError } from './base-adapter.js';

const GTX_URL = 'https://translate.googleapis.com/translate_a/single';

export function parseGoogleTranslateResponse(json, originalQuery, queryType = 'phrase') {
  if (!Array.isArray(json) || !Array.isArray(json[0])) {
    throw new DictionaryError(
      ERROR_CODES.PARSE_ERROR,
      'Google Dịch trả về dữ liệu không đúng cấu trúc.',
      { adapter: 'google_translate', status: 200, detail: 'Expected array[0]' }
    );
  }

  const translated = sanitizeText(
    json[0]
      .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
      .join(' ')
  );

  if (!translated) {
    throw new DictionaryError(
      ERROR_CODES.PARSE_ERROR,
      'Google Dịch không trả về bản dịch hợp lệ.',
      { adapter: 'google_translate', status: 200, detail: 'Empty translated string' }
    );
  }

  const defaultPos = queryType === 'sentence' ? ['SENTENCE'] : ['PHRASE'];
  return createDictionaryEntry({
    word: originalQuery,
    phonetic: '',
    pos: defaultPos,
    definitions: [translated],
    examples: [],
    queryType,
    note: 'Nguồn dự phòng: Google Dịch',
    source: 'google_translate',
  });
}

export class GoogleTranslateAdapter extends BaseDictionaryAdapter {
  constructor() {
    super('google_translate', 'Google Dịch (Dự phòng)');
  }

  async lookup(word, options = {}) {
    const timeoutMs = options.timeoutMs || CACHE_LIMITS.DEFAULT_TIMEOUT_MS;
    const params = new URLSearchParams({
      client: 'gtx',
      sl: 'en',
      tl: 'vi',
      dt: 't',
      q: word,
    });
    const url = `${GTX_URL}?${params.toString()}`;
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
          `Google Dịch quá thời gian (${timeoutMs}ms).`,
          { adapter: this.name, detail: `Timeout ${timeoutMs}ms`, retryable: true }
        );
      }
      throw new DictionaryError(
        ERROR_CODES.NETWORK_ERROR,
        'Không thể kết nối tới Google Dịch.',
        { adapter: this.name, detail: err?.message || 'Network error', retryable: true }
      );
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 429) {
      throw new DictionaryError(
        ERROR_CODES.RATE_LIMITED,
        'Google Dịch đang giới hạn tần suất (HTTP 429).',
        { adapter: this.name, status: 429, detail: 'HTTP 429', retryable: false }
      );
    }

    if (!response.ok) {
      throw new DictionaryError(
        ERROR_CODES.HTTP_STATUS_ERROR,
        `Google Dịch trả lỗi HTTP ${response.status}.`,
        {
          adapter: this.name,
          status: response.status,
          detail: `HTTP ${response.status}`,
          retryable: response.status >= 500,
        }
      );
    }

    let json;
    try {
      json = await response.json();
    } catch (err) {
      throw new DictionaryError(
        ERROR_CODES.PARSE_ERROR,
        'Google Dịch trả về JSON không hợp lệ.',
        { adapter: this.name, status: 200, detail: err?.message || 'Invalid JSON' }
      );
    }

    return parseGoogleTranslateResponse(json, word, options.queryType || 'phrase');
  }
}
