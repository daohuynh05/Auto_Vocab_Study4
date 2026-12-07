import { CACHE_LIMITS, ERROR_CODES } from '../../shared/constants.js';
import { DictionaryError } from './base-adapter.js';
import { VdictAdapter } from './vdict-adapter.js';
import { FreeDictAdapter } from './free-dict-adapter.js';
import { GeminiAdapter } from './gemini-adapter.js';
import { GoogleTranslateAdapter } from './google-translate-adapter.js';

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class AdapterRegistry {
  constructor() {
    this.adapters = new Map();
    this.register(new VdictAdapter());
    this.register(new FreeDictAdapter());
    this.register(new GeminiAdapter());
    this.register(new GoogleTranslateAdapter());
  }

  register(adapter) {
    this.adapters.set(adapter.name, adapter);
  }

  getAdapterChain(options = {}) {
    const {
      queryType = 'word',
      enableFallback = false,
      enableGeminiForPhrases = true,
      enableGeminiFallback = true,
      enableGoogleTranslateSafetyNet = true,
      hasGeminiKey = false,
    } = options;

    const names = [];

    // Phrase or sentence -> Gemini Flash first, then Google Translate safety net if enabled
    if (queryType === 'phrase' || queryType === 'sentence') {
      if (enableGeminiForPhrases) {
        names.push('gemini');
      }
      if (enableGoogleTranslateSafetyNet) {
        names.push('google_translate');
      }
      if (names.length === 0) names.push('gemini');
      return names.map((n) => this.adapters.get(n)).filter(Boolean);
    }

    // Single/two-word query -> VDict first (fast, free, rich IPA/POS/examples)
    names.push('vdict');
    if (enableGeminiFallback && hasGeminiKey) {
      names.push('gemini');
    }
    if (enableGoogleTranslateSafetyNet) {
      names.push('google_translate');
    }
    if (enableFallback) {
      names.push('free_dictionary');
    }

    return names.map((name) => this.adapters.get(name)).filter(Boolean);
  }

  async lookupWithDiagnostics(word, options = {}) {
    const chain = this.getAdapterChain(options);
    const attempts = [];

    for (const adapter of chain) {
      const adapterOpts = adapter.name === 'gemini'
        ? {
            apiKey: options.geminiApiKey,
            model: options.geminiModel,
            fallbackModels: options.geminiFallbackModels,
            queryType: options.queryType,
          }
        : options;

      // GeminiAdapter handles its own multi-model failover; others get 1 controlled retry on network/5xx
      const maxAttempts = adapter.name === 'gemini' ? 1 : 2;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          const entry = await adapter.lookup(word, adapterOpts);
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

          if (Array.isArray(dictErr.attempts) && dictErr.attempts.length > 0) {
            attempts.push(...dictErr.attempts);
          } else {
            attempts.push({
              adapter: dictErr.adapter || adapter.name,
              attempt,
              code: dictErr.code,
              status: dictErr.status,
              detail: dictErr.detail || dictErr.message,
            });
          }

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
    case ERROR_CODES.API_KEY_MISSING:
      return 'Chưa có Gemini API Key. Hãy nhập API Key miễn phí trong Cài đặt để dịch cụm từ / câu.';
    case ERROR_CODES.AUTH_REQUIRED:
      return 'Gemini API Key không hợp lệ. Vui lòng kiểm tra lại trong Cài đặt.';
    case ERROR_CODES.RATE_LIMITED:
      return 'API đang tạm giới hạn tốc độ (HTTP 429). Vui lòng thử lại sau vài giây.';
    case ERROR_CODES.NOT_FOUND:
      return `Không tìm thấy từ "${word}" trên ${attempt.adapter}.`;
    case ERROR_CODES.TIMEOUT:
      return `Quá thời gian kết nối tới ${attempt.adapter}.`;
    case ERROR_CODES.NETWORK_ERROR:
      return `Lỗi kết nối mạng khi tra từ trên ${attempt.adapter}.`;
    case ERROR_CODES.HTTP_STATUS_ERROR:
      return `${attempt.adapter} trả về lỗi HTTP ${attempt.status || 'không xác định'}.`;
    case ERROR_CODES.PARSE_ERROR:
      return `${attempt.adapter}: Không phân tích được dữ liệu trả về.`;
    default:
      return attempt.detail || `Tra từ thất bại (${attempt.code}).`;
  }
}
