import test from 'node:test';
import assert from 'node:assert/strict';
import { ERROR_CODES } from '../src/shared/constants.js';
import {
  buildModelChain,
  GeminiAdapter,
  parseGeminiResponse,
  salvageTruncatedJson,
} from '../src/background/adapters/gemini-adapter.js';
import { parseGoogleTranslateResponse } from '../src/background/adapters/google-translate-adapter.js';
import { AdapterRegistry } from '../src/background/adapters/adapter-registry.js';

test('parseGeminiResponse parses structured sentence response with keyVocabulary', () => {
  const mockApiJson = {
    candidates: [
      {
        content: {
          parts: [
            {
              text: JSON.stringify({
                translation: 'Nhân viên thứ hai kiểm tra từng bản in thử của khách hàng.',
                pos: ['SENTENCE'],
                grammarNote: 'Cấu trúc check A against B nghĩa là đối chiếu A với B.',
                keyVocabulary: [
                  { term: 'client proof', meaning: 'bản in thử của khách hàng', pos: 'PHRASE' },
                ],
                examples: [],
              }),
            },
          ],
        },
      },
    ],
  };

  const entry = parseGeminiResponse(
    mockApiJson,
    'The second employee checks each client proof.',
    'sentence',
    'gemini-3.8-flash'
  );
  assert.equal(entry.source, 'gemini:gemini-3.8-flash');
  assert.equal(entry.queryType, 'sentence');
  assert.deepEqual(entry.definitions, ['Nhân viên thứ hai kiểm tra từng bản in thử của khách hàng.']);
  assert.equal(entry.keyVocabulary.length, 1);
  assert.equal(entry.keyVocabulary[0].term, 'client proof');
  assert.equal(entry.note, 'Cấu trúc check A against B nghĩa là đối chiếu A với B.');
});

test('parseGeminiResponse salvages real truncated MAX_TOKENS JSON with repetition loop', () => {
  const realBrokenPayload = {
    candidates: [
      {
        content: {
          parts: [
            {
              text: '{\n  "translation": "xem xét; do; bởi vì; chiếu theo",\n  "pos": [\n    "PHRASE"\n  ],\n  "grammarNote": "Thường đứng ở đầu hoặc cuối câu để giới thiệu lý do hoặc hoàn cảnh dẫn đến một quyết định.",\n  "phonetic": "/ɪn laɪt ɒv /vəɡ/vəɡəz/ʌvəz/vəɡəz/ʌvəz/vəɡəz',
            },
          ],
        },
        finishReason: 'MAX_TOKENS',
      },
    ],
  };

  const salvaged = salvageTruncatedJson(realBrokenPayload.candidates[0].content.parts[0].text);
  assert.ok(salvaged);
  assert.equal(salvaged.translation, 'xem xét; do; bởi vì; chiếu theo');

  const entry = parseGeminiResponse(realBrokenPayload, 'in light of', 'phrase', 'gemini-3.5-flash-lite');
  assert.deepEqual(entry.definitions, ['xem xét; do; bởi vì; chiếu theo']);
  assert.deepEqual(entry.pos, ['PHRASE']);
  assert.ok(entry.note.includes('giới thiệu lý do'));
});

test('buildModelChain deduplicates and strips models/ prefix', () => {
  assert.deepEqual(
    buildModelChain('models/gemini-3.8-flash', 'gemini-3.6-flash, gemini-3.8-flash, gemini-3.5-flash-lite'),
    ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']
  );
});

test('GeminiAdapter throws API_KEY_MISSING when apiKey is empty', async () => {
  const adapter = new GeminiAdapter();
  await assert.rejects(
    () => adapter.lookup('in light of', { apiKey: '' }),
    (err) => err.code === ERROR_CODES.API_KEY_MISSING && err.adapter === 'gemini'
  );
});

test('parseGoogleTranslateResponse merges translated segments cleanly', () => {
  const mockGtx = [[['xét đến tình hình gần đây', 'in light of recent events', null, null, 10]], null, 'en'];
  const entry = parseGoogleTranslateResponse(mockGtx, 'in light of recent events', 'phrase');
  assert.equal(entry.source, 'google_translate');
  assert.deepEqual(entry.definitions, ['xét đến tình hình gần đây']);
});

test('AdapterRegistry includes google_translate safety net when enabled', () => {
  const reg = new AdapterRegistry();
  const phraseChain = reg.getAdapterChain({
    queryType: 'phrase',
    enableGeminiForPhrases: true,
    enableGoogleTranslateSafetyNet: true,
    hasGeminiKey: true,
  });
  assert.deepEqual(phraseChain.map((a) => a.name), ['gemini', 'google_translate']);

  const wordChain = reg.getAdapterChain({
    queryType: 'word',
    enableGeminiFallback: true,
    enableGoogleTranslateSafetyNet: true,
    hasGeminiKey: true,
  });
  assert.deepEqual(wordChain.map((a) => a.name), ['vdict', 'gemini', 'google_translate']);
});
