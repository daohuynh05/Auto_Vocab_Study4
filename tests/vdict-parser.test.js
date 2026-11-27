import test from 'node:test';
import assert from 'node:assert/strict';
import { ERROR_CODES } from '../src/shared/constants.js';
import { parseVdictHtml } from '../src/background/parsers/vdict-parser.js';

const VALID_VDICT_HTML = `<!DOCTYPE html>
<html lang="vi">
<body>
<main id="contents">
  <article class="word-entry" data-has-unified="true">
    <div class="word-entry-heading">
      <h1>resilient</h1>
      <div class="pronunciation"><span class="ipa">/ɹɪˈzɪljənt/</span></div>
    </div>
    <div id="unifiedDefinition">
      <section class="word-type-section unified-senses" data-pos="adjective">
        <h2 class="word-type">tính từ</h2>
        <ol class="meanings-list">
          <li class="meaning">
            <div class="meaning-value unified-translation"><strong>kiên <span class="d_2">cường</span></strong><span class="unified-alternatives">; <span class="d_2">dẻo dai</span></span></div>
            <ul class="examples-list">
              <li class="example">
                <div><span class="d_1">Children</span> <span class="d_1">are</span> <span class="d_1">resilient</span>.</div>
                <div class="translation"><span class="d_2">Trẻ</span> em kiên <span class="d_2">cường</span>.</div>
              </li>
            </ul>
          </li>
        </ol>
      </section>
      <section class="word-type-section unified-notes">
        <h2 class="word-type">Lưu ý sử dụng</h2>
        <ul><li>Danh từ tương ứng là <span class="d_1">resilience</span>.</li></ul>
      </section>
    </div>
  </article>
</main>
</body>
</html>`;

test('parseVdictHtml parses unified VDict HTML accurately', () => {
  const entry = parseVdictHtml(VALID_VDICT_HTML, 'resilient');
  assert.equal(entry.word, 'resilient');
  assert.equal(entry.phonetic, '/ɹɪˈzɪljənt/');
  assert.deepEqual(entry.pos, ['ADJ']);
  assert.deepEqual(entry.definitions, ['kiên cường; dẻo dai']);
  assert.deepEqual(entry.examples, [
    { en: 'Children are resilient.', vi: 'Trẻ em kiên cường.' },
  ]);
  assert.equal(entry.note, 'Danh từ tương ứng là resilience.');
  assert.equal(entry.source, 'vdict');
});

test('parseVdictHtml throws NOT_FOUND when page explicitly reports not found', () => {
  const notFoundHtml = `<html><body><main id="contents"><div class="alert">Không tìm thấy từ này trong từ điển.</div>${' '.repeat(100)}</main></body></html>`;
  assert.throws(
    () => parseVdictHtml(notFoundHtml, 'xyzabc'),
    (err) => err.code === ERROR_CODES.NOT_FOUND && err.adapter === 'vdict'
  );
});

test('parseVdictHtml throws PARSE_ERROR when DOM structure changed unexpectedly', () => {
  const brokenHtml = `<html><body><main id="contents"><div class="completely-new-layout">Some unexpected content without selectors</div>${' '.repeat(120)}</main></body></html>`;
  assert.throws(
    () => parseVdictHtml(brokenHtml, 'resilient'),
    (err) => err.code === ERROR_CODES.PARSE_ERROR && err.adapter === 'vdict'
  );
});
