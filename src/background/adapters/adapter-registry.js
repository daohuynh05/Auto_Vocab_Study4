import { CACHE_LIMITS, ERROR_CODES } from '../../shared/constants.js';
import { DictionaryError } from './base-adapter.js';
import { VdictAdapter } from './vdict-adapter.js';
import { FreeDictAdapter } from './free-dict-adapter.js';

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class AdapterRegistry {
  constructor() {
    this.adapters = new Map();
    this.register(new VdictAdapter());
    this.register(new FreeDictAdapter());
  }

  register(adapter) {
    this.adapters.set(adapter.name, adapter);
  }

  getAdapterChain(enableFallback = false) {
    const names = enableFallback ? ['vdict', 'free_dictionary'] : ['vdict'];
    return names.map((name) => this.adapters.get(name)).filter(Boolean);
  }

  async lookupWithDiagnostics(word, options = {}) {
    const chain = this.getAdapterChain(Boolean(options.enableFallback));
    const attempts = [];

    for (const adapter of chain) {
      const maxAttempts = 2; // 1 initial + at most 1 controlled retry for network/5xx
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          const entry = await adapter.lookup(word, options);
          return {
            ok: true,
            entry,
            fallbackWarnings: attempts.length > 0 ? attempts : [],
          };
        } catch (err) {
          const dictErr = err instanceof DictionaryError
            ? err
            : new DictionaryError(
                ERROR_CODES.INTERNAL_ERROR,
                err?.message || 'Lỗi không xác định khi tra từ.',
                { adapter: adapter.name, detail: err?.stack || String(err) }
              );

          attempts.push({
            adapter: dictErr.adapter || adapter.name,
            attempt,
            code: dictErr.code,
            status: dictErr.status,
            detail: dictErr.detail || dictErr.message,
          });

          if (dictErr.retryable && attempt < maxAttempts) {
            await delay(CACHE_LIMITS.RETRY_DELAY_MS);
            continue;
          }
          break;
        }
      }
    }

    const primaryAttempt = attempts[0] || {
      adapter: 'vdict',
      code: ERROR_CODES.INTERNAL_ERROR,
      status: null,
      detail: 'Không có adapter khả dụng.',
    };

    const lastAttempt = attempts[attempts.length - 1] || primaryAttempt;
    const summaryError = new DictionaryError(
      primaryAttempt.code,
      buildUserErrorMessage(primaryAttempt, word),
      {
        adapter: primaryAttempt.adapter,
        status: primaryAttempt.status,
        detail: lastAttempt.detail,
        attempts,
      }
    );

    return {
      ok: false,
      error: summaryError.toJSON(),
    };
  }
}

function buildUserErrorMessage(attempt, word) {
  switch (attempt.code) {
    case ERROR_CODES.NOT_FOUND:
      return `Không tìm thấy từ "${word}" trên ${attempt.adapter}.`;
    case ERROR_CODES.TIMEOUT:
      return `Quá thời gian kết nối tới ${attempt.adapter}.`;
    case ERROR_CODES.NETWORK_ERROR:
      return `Lỗi kết nối mạng khi tra từ trên ${attempt.adapter}.`;
    case ERROR_CODES.HTTP_STATUS_ERROR:
      return `${attempt.adapter} trả về lỗi HTTP ${attempt.status || 'không xác định'}.`;
    case ERROR_CODES.PARSE_ERROR:
      return `${attempt.adapter}: Không phân tích được dữ liệu HTML (có thể cấu trúc trang đã thay đổi).`;
    default:
      return attempt.detail || `Tra từ thất bại (${attempt.code}).`;
  }
}
