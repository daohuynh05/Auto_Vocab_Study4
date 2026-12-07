import { ERROR_CODES } from '../../shared/constants.js';
import { sanitizeText } from '../../shared/text-utils.js';
import { BaseDictionaryAdapter, createDictionaryEntry, DictionaryError } from './base-adapter.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const GEMINI_TIMEOUT_MS = 14000;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    translation: { type: 'STRING' },
    pos: { type: 'ARRAY', items: { type: 'STRING' } },
    grammarNote: { type: 'STRING' },
    keyVocabulary: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          term: { type: 'STRING' },
          meaning: { type: 'STRING' },
          pos: { type: 'STRING' },
        },
        required: ['term', 'meaning'],
      },
    },
    examples: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          en: { type: 'STRING' },
          vi: { type: 'STRING' },
        },
        required: ['en', 'vi'],
      },
    },
  },
  required: ['translation', 'pos', 'grammarNote'],
};

function buildPrompt(text, queryType) {
  if (queryType === 'sentence') {
    return [
      'Bạn là trợ lý từ điển Anh-Việt cho người học TOEIC/IELTS.',
      `Dịch câu tiếng Anh sau sang tiếng Việt tự nhiên, sát ngữ cảnh: "${text}"`,
      'Chỉ trả về JSON hợp lệ với các key:',
      '- translation: bản dịch tiếng Việt tự nhiên.',
      '- pos: ["SENTENCE"].',
      '- grammarNote: giải thích ngắn gọn (1-2 câu tiếng Việt) cấu trúc ngữ pháp hoặc idiom đáng chú ý.',
      '- keyVocabulary: trích 1 đến 3 cụm từ ăn điểm nhất trong câu (term, meaning tiếng Việt ngắn, pos dạng N/V/ADJ/PHRASE/IDIOM).',
      '- examples: [].',
    ].join('\n');
  }

  return [
    'Bạn là trợ lý từ điển Anh-Việt cho người học TOEIC/IELTS.',
    `Giải nghĩa từ/cụm từ tiếng Anh sau sang tiếng Việt: "${text}"`,
    'Chỉ trả về JSON hợp lệ với các key (KHÔNG sinh phiên âm IPA):',
    '- translation: nghĩa tiếng Việt ngắn gọn, tự nhiên (phân cách nghĩa chính bằng "; ").',
    '- pos: mảng loại từ ngắn (VD: ["PHRASE"], ["IDIOM"], ["N"], ["V"], ["ADJ"]).',
    '- grammarNote: 1 câu ngắn giải thích cách dùng hoặc sắc thái ngữ cảnh.',
    '- keyVocabulary: [].',
    '- examples: 1 đến 2 câu ví dụ ngắn thực tế kèm bản dịch tiếng Việt (en, vi).',
  ].join('\n');
}

function unescapeJsonString(raw) {
  try {
    return JSON.parse(`"${raw}"`);
  } catch {
    return raw.replace(/\\n/g, ' ').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
}

export function salvageTruncatedJson(rawText) {
  if (typeof rawText !== 'string' || !rawText.includes('{')) return null;

  const extractStringField = (key) => {
    const re = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`);
    const m = re.exec(rawText);
    return m ? sanitizeText(unescapeJsonString(m[1])) : '';
  };

  const translation = extractStringField('translation');
  if (!translation) return null;

  const grammarNote = extractStringField('grammarNote');
  let pos = [];
  const posMatch = /"pos"\s*:\s*\[([\s\S]*?)\]/.exec(rawText);
  if (posMatch) {
    pos = Array.from(posMatch[1].matchAll(/"((?:[^"\\]|\\.)*)"/g))
      .map((m) => sanitizeText(unescapeJsonString(m[1])))
      .filter(Boolean);
  }

  const examples = [];
  const exBlockMatch = /"examples"\s*:\s*\[([\s\S]*?)(?:\]|$)/.exec(rawText);
  if (exBlockMatch) {
    const objRe = /\{\s*"en"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,\s*"vi"\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}/g;
    let m;
    while ((m = objRe.exec(exBlockMatch[1])) !== null) {
      examples.push({
        en: sanitizeText(unescapeJsonString(m[1])),
        vi: sanitizeText(unescapeJsonString(m[2])),
      });
    }
  }

  return { translation, pos, grammarNote, examples, keyVocabulary: [], salvaged: true };
}

export function parseGeminiResponse(apiJson, originalQuery, queryType = 'phrase', modelUsed = '') {
  const candidate = apiJson?.candidates?.[0];
  const rawText = candidate?.content?.parts?.[0]?.text;
  if (!rawText || typeof rawText !== 'string') {
    throw new DictionaryError(
      ERROR_CODES.PARSE_ERROR,
      'Gemini không trả về nội dung văn bản hợp lệ.',
      { adapter: 'gemini', status: 200, detail: JSON.stringify(apiJson || {}).slice(0, 200) }
    );
  }

  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  let data = null;
  let salvaged = false;

  try {
    data = JSON.parse(cleaned);
  } catch (err) {
    data = salvageTruncatedJson(cleaned);
    if (data) {
      salvaged = true;
    } else {
      const reason = candidate?.finishReason ? ` (finishReason=${candidate.finishReason})` : '';
      throw new DictionaryError(
        ERROR_CODES.PARSE_ERROR,
        `Gemini trả về JSON không hợp lệ${reason}.`,
        { adapter: 'gemini', status: 200, detail: err?.message || cleaned.slice(0, 180) }
      );
    }
  }

  const translation = sanitizeText(data?.translation || '');
  if (!translation) {
    throw new DictionaryError(
      ERROR_CODES.PARSE_ERROR,
      'Gemini không trả về trường translation.',
      { adapter: 'gemini', status: 200, detail: cleaned.slice(0, 160) }
    );
  }

  const fallbackPos = queryType === 'sentence' ? ['SENTENCE'] : ['PHRASE'];
  const pos = Array.isArray(data.pos) && data.pos.length > 0 ? data.pos : fallbackPos;
  const noteText = sanitizeText(data.grammarNote || '');

  return createDictionaryEntry({
    word: originalQuery,
    phonetic: '',
    pos,
    definitions: [translation],
    examples: Array.isArray(data.examples) ? data.examples.slice(0, 3) : [],
    keyVocabulary: Array.isArray(data.keyVocabulary) ? data.keyVocabulary.slice(0, 4) : [],
    queryType,
    note: salvaged && noteText ? noteText : noteText,
    source: modelUsed ? `gemini:${modelUsed}` : 'gemini',
  });
}

export function buildModelChain(primaryModel, fallbackCsv = '') {
  const list = [];
  const add = (m) => {
    const clean = sanitizeText(m).replace(/^models\//i, '');
    if (clean && !list.includes(clean)) list.push(clean);
  };
  add(primaryModel || 'gemini-3.8-flash');
  if (Array.isArray(fallbackCsv)) {
    fallbackCsv.forEach(add);
  } else if (typeof fallbackCsv === 'string') {
    fallbackCsv.split(/[\s,;]+/).forEach(add);
  }
  return list;
}

export async function listAvailableGeminiModels(apiKey) {
  const key = sanitizeText(apiKey || '');
  if (!key) {
    return {
      ok: false,
      error: { code: ERROR_CODES.API_KEY_MISSING, message: 'Chưa nhập Gemini API Key.' },
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`${GEMINI_API_BASE}?pageSize=100`, {
      method: 'GET',
      credentials: 'omit',
      signal: controller.signal,
      headers: { 'x-goog-api-key': key },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: {
          code: res.status === 401 || res.status === 403 ? ERROR_CODES.AUTH_REQUIRED : ERROR_CODES.HTTP_STATUS_ERROR,
          message: json?.error?.message || `HTTP ${res.status}`,
        },
      };
    }

    const NON_TEXT_MODEL_RE = /omni|image|tts|audio|live|video|veo|robotics|computer-use|embedding|aqa|deep-research/i;
    const models = (json.models || [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          /^models\/gemini-/i.test(m.name || '') &&
          !NON_TEXT_MODEL_RE.test(m.name || '')
      )
      .map((m) => ({
        id: m.name.replace(/^models\//i, ''),
        displayName: m.displayName || m.name.replace(/^models\//i, ''),
      }))
      .sort((a, b) => {
        const aFlash = /flash/i.test(a.id) ? 0 : 1;
        const bFlash = /flash/i.test(b.id) ? 0 : 1;
        if (aFlash !== bFlash) return aFlash - bFlash;
        return b.id.localeCompare(a.id);
      });

    return { ok: true, models };
  } catch (err) {
    return {
      ok: false,
      error: {
        code: err?.name === 'AbortError' ? ERROR_CODES.TIMEOUT : ERROR_CODES.NETWORK_ERROR,
        message: err?.message || 'Không tải được danh sách model.',
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

export class GeminiAdapter extends BaseDictionaryAdapter {
  constructor() {
    super('gemini', 'Gemini Flash AI');
  }

  async callSingleModel(model, word, queryType, apiKey, timeoutMs, useMinimalConfig = false) {
    const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const generationConfig = useMinimalConfig
      ? { temperature: 0.3, maxOutputTokens: 768, responseMimeType: 'application/json' }
      : {
          temperature: 0.3,
          maxOutputTokens: 768,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        };

    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        credentials: 'omit',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: buildPrompt(word, queryType) }] }],
          generationConfig,
        }),
      });
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') {
        throw new DictionaryError(
          ERROR_CODES.TIMEOUT,
          `Gemini (${model}) phản hồi quá thời gian (${timeoutMs}ms).`,
          { adapter: `gemini:${model}`, detail: `Timeout ${timeoutMs}ms`, retryable: true }
        );
      }
      throw new DictionaryError(
        ERROR_CODES.NETWORK_ERROR,
        `Không thể kết nối tới Gemini (${model}).`,
        { adapter: `gemini:${model}`, detail: err?.message || 'Fetch error', retryable: true }
      );
    } finally {
      clearTimeout(timer);
    }

    const rawText = await response.text();
    let json = null;
    try {
      json = JSON.parse(rawText);
    } catch {
      // Handled below
    }

    const apiMsg = json?.error?.message || `HTTP ${response.status}`;

    // Self-healing: if Google rejects an optional config field (HTTP 400 non-key error), retry once with minimal payload
    if (response.status === 400 && !useMinimalConfig && !/api key/i.test(apiMsg)) {
      return this.callSingleModel(model, word, queryType, apiKey, timeoutMs, true);
    }

    if (response.status === 429) {
      throw new DictionaryError(
        ERROR_CODES.RATE_LIMITED,
        `Gemini (${model}) tạm hết hạn mức (HTTP 429).`,
        { adapter: `gemini:${model}`, status: 429, detail: apiMsg, retryable: false }
      );
    }

    if (response.status === 401 || response.status === 403 || (response.status === 400 && /api key/i.test(apiMsg))) {
      throw new DictionaryError(
        ERROR_CODES.AUTH_REQUIRED,
        'Gemini API Key không hợp lệ hoặc bị từ chối.',
        { adapter: `gemini:${model}`, status: response.status, detail: apiMsg, retryable: false }
      );
    }

    if (response.status === 404) {
      throw new DictionaryError(
        ERROR_CODES.NOT_FOUND,
        `Model "${model}" không tồn tại hoặc đã ngừng hỗ trợ (HTTP 404).`,
        { adapter: `gemini:${model}`, status: 404, detail: apiMsg, retryable: false }
      );
    }

    if (!response.ok) {
      throw new DictionaryError(
        ERROR_CODES.HTTP_STATUS_ERROR,
        `Gemini (${model}) lỗi HTTP ${response.status}: ${apiMsg}`,
        { adapter: `gemini:${model}`, status: response.status, detail: apiMsg, retryable: response.status >= 500 }
      );
    }

    return parseGeminiResponse(json, word, queryType, model);
  }

  async lookup(word, options = {}) {
    const apiKey = sanitizeText(options.apiKey || '');
    if (!apiKey) {
      throw new DictionaryError(
        ERROR_CODES.API_KEY_MISSING,
        'Chưa nhập Gemini API Key trong Cài đặt để dịch cụm từ / câu.',
        { adapter: this.name, detail: 'Missing geminiApiKey in storage.local', retryable: false }
      );
    }

    const models = buildModelChain(options.model, options.fallbackModels);
    const queryType = options.queryType || 'phrase';
    const timeoutMs = options.timeoutMs || GEMINI_TIMEOUT_MS;
    const modelAttempts = [];

    for (const model of models) {
      try {
        return await this.callSingleModel(model, word, queryType, apiKey, timeoutMs, false);
      } catch (err) {
        const dictErr = err instanceof DictionaryError
          ? err
          : new DictionaryError(ERROR_CODES.INTERNAL_ERROR, err?.message || 'Gemini error', {
              adapter: `gemini:${model}`,
            });

        modelAttempts.push({
          adapter: dictErr.adapter || `gemini:${model}`,
          code: dictErr.code,
          status: dictErr.status,
          detail: dictErr.detail || dictErr.message,
        });

        // Stop failover immediately on invalid API key (no point trying other models)
        if (dictErr.code === ERROR_CODES.AUTH_REQUIRED) {
          dictErr.attempts = modelAttempts;
          throw dictErr;
        }
      }
    }

    const last = modelAttempts[modelAttempts.length - 1] || {
      code: ERROR_CODES.HTTP_STATUS_ERROR,
      detail: 'Tất cả model Gemini đều thất bại.',
    };
    throw new DictionaryError(
      last.code,
      `Tất cả ${models.length} model Gemini đều không khả dụng (${last.detail}).`,
      {
        adapter: this.name,
        status: last.status ?? null,
        detail: modelAttempts.map((a) => `${a.adapter}: ${a.status || a.code}`).join(' | '),
        attempts: modelAttempts,
        retryable: false,
      }
    );
  }
}
