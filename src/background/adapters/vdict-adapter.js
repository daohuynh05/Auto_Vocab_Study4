import { CACHE_LIMITS, ERROR_CODES } from '../../shared/constants.js';
import { BaseDictionaryAdapter, DictionaryError } from './base-adapter.js';
import { parseVdictHtml } from '../parsers/vdict-parser.js';

export class VdictAdapter extends BaseDictionaryAdapter {
  constructor() {
    super('vdict', 'VDict (Anh - Việt)');
  }

  async lookup(word, options = {}) {
    const timeoutMs = options.timeoutMs || CACHE_LIMITS.DEFAULT_TIMEOUT_MS;
    const url = `https://vdict.com/${encodeURIComponent(word)},1,0,0.html`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response;
    try {
      response = await fetch(url, {
        method: 'GET',
        credentials: 'omit',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') {
        throw new DictionaryError(
          ERROR_CODES.TIMEOUT,
          `VDict phản hồi quá thời gian (${timeoutMs}ms).`,
          {
            adapter: this.name,
            detail: `AbortController timeout sau ${timeoutMs}ms khi tải ${url}`,
            retryable: true,
          }
        );
      }
      throw new DictionaryError(
        ERROR_CODES.NETWORK_ERROR,
        'Không thể kết nối tới VDict (kiểm tra kết nối mạng).',
        {
          adapter: this.name,
          detail: err?.message || 'Fetch network failure',
          retryable: true,
        }
      );
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 404) {
      throw new DictionaryError(
        ERROR_CODES.NOT_FOUND,
        `Không tìm thấy từ "${word}" trên VDict (HTTP 404).`,
        {
          adapter: this.name,
          status: 404,
          detail: `HTTP 404 Not Found tại ${url}`,
          retryable: false,
        }
      );
    }

    if (!response.ok) {
      const isServerErr = response.status >= 500;
      throw new DictionaryError(
        ERROR_CODES.HTTP_STATUS_ERROR,
        `VDict trả về lỗi HTTP ${response.status}.`,
        {
          adapter: this.name,
          status: response.status,
          detail: `HTTP ${response.status} ${response.statusText || ''}`.trim(),
          retryable: isServerErr,
        }
      );
    }

    const html = await response.text();
    return parseVdictHtml(html, word);
  }
}
