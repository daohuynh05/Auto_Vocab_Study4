import test from 'node:test';
import assert from 'node:assert/strict';
import { ERROR_CODES } from '../src/shared/constants.js';
import { GeminiAdapter, parseGeminiResponse } from '../src/background/adapters/gemini-adapter.js';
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
                phonetic: '',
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
    'sentence'
  );
  assert.equal(entry.source, 'gemini');
  assert.equal(entry.queryType, 'sentence');
  assert.deepEqual(entry.definitions, ['Nhân viên thứ hai kiểm tra từng bản in thử của khách hàng.']);
  assert.equal(entry.keyVocabulary.length, 1);
  assert.equal(entry.keyVocabulary[0].term, 'client proof');
  assert.equal(entry.note, 'Cấu trúc check A against B nghĩa là đối chiếu A với B.');
});

test('GeminiAdapter throws API_KEY_MISSING when apiKey is empty', async () => {
  const adapter = new GeminiAdapter();
  await assert.rejects(
    () => adapter.lookup('in light of', { apiKey: '' }),
    (err) => err.code === ERROR_CODES.API_KEY_MISSING && err.adapter === 'gemini'
  );
});

test('AdapterRegistry routes phrases directly to Gemini and words to VDict first', () => {
  const reg = new AdapterRegistry();
  const phraseChain = reg.getAdapterChain({
    queryType: 'phrase',
    enableGeminiForPhrases: true,
    hasGeminiKey: true,
  });
  assert.deepEqual(phraseChain.map((a) => a.name), ['gemini']);

  const wordChain = reg.getAdapterChain({
    queryType: 'word',
    enableGeminiFallback: true,
    hasGeminiKey: true,
  });
  assert.deepEqual(wordChain.map((a) => a.name), ['vdict', 'gemini']);
});
