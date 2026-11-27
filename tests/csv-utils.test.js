import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSixColumnCsv, escapeCsvCell, entryToSixColumnRow } from '../src/shared/csv-utils.js';

test('escapeCsvCell handles commas, quotes, and newlines per RFC 4180', () => {
  assert.equal(escapeCsvCell('simple'), 'simple');
  assert.equal(escapeCsvCell('a, b'), '"a, b"');
  assert.equal(escapeCsvCell('say "hi"'), '"say ""hi"""');
  assert.equal(escapeCsvCell('line1\nline2'), '"line1\nline2"');
});

test('entryToSixColumnRow always produces exactly 6 columns', () => {
  const row = entryToSixColumnRow({
    word: 'resilient',
    definitions: ['kiên cường', 'đàn hồi'],
    examples: [
      { en: 'Children are resilient.', vi: 'Trẻ em kiên cường.' },
      { en: 'Rubber is resilient.', vi: 'Cao su đàn hồi.' },
      { en: 'Third example ignored in CSV', vi: '' },
    ],
    phonetic: '/ɹɪˈzɪljənt/',
    pos: ['ADJ'],
    note: 'Danh từ là resilience',
  });

  assert.equal(row.length, 6);
  assert.equal(row[0], 'resilient');
  assert.equal(row[1], 'kiên cường; đàn hồi');
  assert.equal(row[2], 'Children are resilient. — Trẻ em kiên cường.');
  assert.equal(row[3], 'Rubber is resilient. — Cao su đàn hồi.');
  assert.equal(row[4], '/ɹɪˈzɪljənt/');
  assert.equal(row[5], '[ADJ] Danh từ là resilience');
});

test('buildSixColumnCsv prepends UTF-8 BOM and exact 6 Vietnamese headers', () => {
  const csv = buildSixColumnCsv([
    {
      word: 'employee',
      definitions: ['nhân viên, người làm công'],
      examples: [{ en: 'He is a good "employee".', vi: 'Anh ấy là nhân viên tốt.' }],
      phonetic: '/ɪmˈplɔɪ.iː/',
      pos: ['N'],
      note: '',
    },
  ]);

  assert.ok(csv.startsWith('\uFEFF'));
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines[0], 'Từ mới,Định Nghĩa,Ví dụ 1,Ví dụ 2,Phiên Âm,Ghi Chú');
  assert.ok(lines[1].includes('"nhân viên, người làm công"'));
  assert.ok(lines[1].includes('"He is a good ""employee"". — Anh ấy là nhân viên tốt."'));
});
