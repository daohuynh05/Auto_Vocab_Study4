import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyQuery,
  normalizeQuery,
  normalizePos,
  formatBilingualExample,
  suggestBaseForms,
  formatStudy4CopyTemplate,
} from '../src/shared/text-utils.js';

test('normalizeQuery strips edge punctuation, smart quotes, and supports phrases/sentences up to 500 chars', () => {
  assert.equal(normalizeQuery('  “resilient,” '), 'resilient');
  assert.equal(normalizeQuery('don’t!'), "don't");
  assert.equal(normalizeQuery('12345'), '');
  assert.equal(normalizeQuery('in light of recent events'), 'in light of recent events');
  assert.equal(normalizeQuery('a '.repeat(300)), '');
});

test('classifyQuery distinguishes word vs phrase vs sentence', () => {
  assert.equal(classifyQuery('resilient'), 'word');
  assert.equal(classifyQuery('client proof'), 'word');
  assert.equal(classifyQuery('in light of'), 'phrase');
  assert.equal(classifyQuery('The second employee checks each client proof.'), 'sentence');
});

test('normalizePos maps English and Vietnamese POS to Study4 short tags', () => {
  assert.equal(normalizePos('adjective'), 'ADJ');
  assert.equal(normalizePos('noun'), 'N');
  assert.equal(normalizePos('verb'), 'V');
  assert.equal(normalizePos('tính từ'), 'ADJ');
  assert.equal(normalizePos('động từ'), 'V');
});

test('formatBilingualExample formats EN — VI on one line', () => {
  assert.equal(
    formatBilingualExample({ en: 'Children are resilient.', vi: 'Trẻ em rất kiên cường.' }),
    'Children are resilient. — Trẻ em rất kiên cường.'
  );
  assert.equal(formatBilingualExample({ en: 'Only English', vi: '' }), 'Only English');
});

test('suggestBaseForms proposes base forms for inflected words', () => {
  assert.ok(suggestBaseForms('studied').includes('study'));
  assert.ok(suggestBaseForms('running').includes('run'));
  assert.ok(suggestBaseForms('employees').includes('employee'));
});

test('formatStudy4CopyTemplate includes all key Study4 fields', () => {
  const txt = formatStudy4CopyTemplate({
    word: 'employee',
    definitions: ['nhân viên', 'người lao động'],
    pos: ['N'],
    phonetic: '/ɪmˈplɔɪ.iː/',
    examples: [{ en: 'A second employee checks each proof.', vi: 'Nhân viên thứ hai kiểm tra từng bản in.' }],
    note: 'Ghi chú TOEIC',
  });
  assert.ok(txt.includes('Từ mới: employee'));
  assert.ok(txt.includes('Định nghĩa: nhân viên; người lao động'));
  assert.ok(txt.includes('Loại từ: N'));
  assert.ok(txt.includes('Phiên âm: /ɪmˈplɔɪ.iː/'));
  assert.ok(txt.includes('A second employee checks each proof. — Nhân viên thứ hai kiểm tra từng bản in.'));
});
