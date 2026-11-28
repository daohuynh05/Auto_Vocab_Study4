import { ERROR_CODES } from '../../shared/constants.js';
import { sanitizeText } from '../../shared/text-utils.js';
import { BaseDictionaryAdapter, createDictionaryEntry, DictionaryError } from './base-adapter.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const GEMINI_TIMEOUT_MS = 12000;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    translation: { type: 'STRING' },
    pos: { type: 'ARRAY', items: { type: 'STRING' } },
    phonetic: { type: 'STRING' },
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
      `Hãy dịch câu tiếng Anh sau sang tiếng Việt tự nhiên, sát ngữ cảnh: "${text}"`,
      '- translation: bản dịch tiếng Việt tự nhiên.',
      '- pos: ["SENTENCE"].',
      '- phonetic: để chuỗi rỗng "".',
      '- grammarNote: giải thích ngắn gọn (1-2 câu tiếng Việt) cấu trúc ngữ pháp, idiom hoặc bẫy nghĩa đáng chú ý.',
      '- keyVocabulary: trích 1 đến 3 cụm từ/từ vựng ăn điểm nhất trong câu (term, meaning tiếng Việt ngắn gọn, pos dạng N/V/ADJ/PHRASE/IDIOM).',
      '- examples: để mảng rỗng [].',
    ].join('\n');
  }

  return [
    'Bạn là trợ lý từ điển Anh-Việt cho người học TOEIC/IELTS.',
    `Hãy giải nghĩa từ/cụm từ tiếng Anh sau sang tiếng Việt: "${text}"`,
    '- translation: nghĩa tiếng Việt ngắn gọn, tự nhiên (có thể phân cách các nghĩa chính bằng "; ").',
    '- pos: mảng loại từ ngắn gọn (VD: ["PHRASE"], ["IDIOM"], ["N"], ["V"], ["ADJ"]).',
    '- phonetic: IPA ngắn gọn nếu là từ đơn/cụm ngắn, nếu không thì để "".',
    '- grammarNote: 1 câu ngắn giải thích cách dùng hoặc sắc thái ngữ cảnh.',
    '- keyVocabulary: để mảng rỗng [].',
    '- examples: 1 đến 2 câu ví dụ ngắn thực tế kèm bản dịch tiếng Việt (en, vi).',
  ].join('\n');
}

export function parseGeminiResponse(apiJson, originalQuery, queryType = 'phrase') {
  const rawText = apiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText || typeof rawText !== 'string') {
    throw new DictionaryError(
      ERROR_CODES.PARSE_ERROR,
      'Gemini không trả về nội dung văn bản hợp lệ.',
      { adapter: 'gemini', status: 200, detail: JSON.stringify(apiJson || {}).slice(0, 200) }
    );
  }

  let data;
  try {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    data = JSON.parse(cleaned);
  } catch (err) {
    throw new DictionaryError(
      ERROR_CODES.PARSE_ERROR,
      'Gemini trả về JSON không hợp lệ.',
      { adapter: 'gemini', status: 200, detail: err?.message || rawText.slice(0, 160) }
    );
  }

  const translation = sanitizeText(data?.translation || '');
  if (!translation) {
    throw new DictionaryError(
      ERROR_CODES.PARSE_ERROR,
      'Gemini không trả về trường translation.',
      { adapter: 'gemini', status: 200, detail: rawText.slice(0, 160) }
    );
  }

  const fallbackPos = queryType === 'sentence' ? ['SENTENCE'] : ['PHRASE'];
  const pos = Array.isArray(data.pos) && data.pos.length > 0 ? data.pos : fallbackPos;

  return createDictionaryEntry({
    word: originalQuery,
    phonetic: sanitizeText(data.phonetic || ''),
    pos,
    definitions: [translation],
    examples: Array.isArray(data.examples) ? data.examples.slice(0, 3) : [],
    keyVocabulary: Array.isArray(data.keyVocabulary) ? data.keyVocabulary.slice(0, 4) : [],
    queryType,
    note: sanitizeText(data.grammarNote || ''),
    source: 'gemini',
  });
}

export class GeminiAdapter extends BaseDictionaryAdapter {
  constructor() {
    super('gemini', 'Gemini Flash AI');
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

    const model = sanitizeText(options.model || 'gemini-2.5-flash') || 'gemini-2.5-flash';
    const queryType = options.queryType || 'phrase';
    const timeoutMs = options.timeoutMs || GEMINI_TIMEOUT_MS;
    const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const body = {
      contents: [{ parts: [{ text: buildPrompt(word, queryType) }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 380,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
        thinkingConfig: { thinkingBudget: 0 },
      },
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
        body: JSON.stringify(body),
      });
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') {
        throw new DictionaryError(
          ERROR_CODES.TIMEOUT,
          `Gemini phản hồi quá thời gian (${timeoutMs}ms).`,
          { adapter: this.name, detail: `Timeout ${timeoutMs}ms`, retryable: true }
        );
      }
      throw new DictionaryError(
        ERROR_CODES.NETWORK_ERROR,
        'Không thể kết nối tới Gemini API.',
        { adapter: this.name, detail: err?.message || 'Fetch error', retryable: true }
      );
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 429) {
      throw new DictionaryError(
        ERROR_CODES.RATE_LIMITED,
        'Gemini API đang chạm giới hạn Free Tier (HTTP 429). Hãy đợi vài giây rồi thử lại.',
        { adapter: this.name, status: 429, detail: 'HTTP 429 Too Many Requests', retryable: false }
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new DictionaryError(
        ERROR_CODES.AUTH_REQUIRED,
        'Gemini API Key không hợp lệ hoặc không có quyền truy cập (HTTP ' + response.status + ').',
        { adapter: this.name, status: response.status, detail: `HTTP ${response.status}`, retryable: false }
      );
    }

    const rawText = await response.text();
    let json = null;
    try {
      json = JSON.parse(rawText);
    } catch {
      // Handled below
    }

    if (!response.ok) {
      const apiMsg = json?.error?.message || `HTTP ${response.status}`;
      const isBadKey = response.status === 400 && /api key/i.test(apiMsg);
      throw new DictionaryError(
        isBadKey ? ERROR_CODES.AUTH_REQUIRED : ERROR_CODES.HTTP_STATUS_ERROR,
        isBadKey ? 'Gemini API Key không hợp lệ.' : `Gemini API lỗi HTTP ${response.status}: ${apiMsg}`,
        {
          adapter: this.name,
          status: response.status,
          detail: apiMsg,
          retryable: response.status >= 500,
        }
      );
    }

    return parseGeminiResponse(json, word, queryType);
  }
}
