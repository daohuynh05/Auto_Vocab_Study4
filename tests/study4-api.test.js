import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStudy4CreateForm } from '../src/background/study4-api.js';

const STUDY4_CREATE_HTML = `
<div class='container'>
  <h1>Tạo flashcard</h1>
  <form action='/flashcards/terms/create/?view=clean&amp;term=employee&amp;definition=&amp;result=json' method="POST">
    <input name='csrfmiddlewaretoken' type='hidden' value='y41eLjvlO2rgImjr6fmY4dEpL4gbFi2Klp0ah21tpJnEVpVRvY9idX1SNN4xWMVP' />
    <select name='term_list' class="custom-select" required>
      <option value='672453'>Từ vựng mới toiec</option>
      <option value='672670'>employee</option>
      <option value='663716'>Học từ đề</option>
      <option value='299179'>Kiến trúc máy tính</option>
    </select>
  </form>
</div>`;

test('parseStudy4CreateForm extracts csrfmiddlewaretoken and term_list options with single quotes', () => {
  const parsed = parseStudy4CreateForm(STUDY4_CREATE_HTML);
  assert.equal(parsed.isLoginPage, false);
  assert.equal(
    parsed.csrfToken,
    'y41eLjvlO2rgImjr6fmY4dEpL4gbFi2Klp0ah21tpJnEVpVRvY9idX1SNN4xWMVP'
  );
  assert.deepEqual(parsed.lists, [
    { id: '672453', name: 'Từ vựng mới toiec' },
    { id: '672670', name: 'employee' },
    { id: '663716', name: 'Học từ đề' },
    { id: '299179', name: 'Kiến trúc máy tính' },
  ]);
});

test('parseStudy4CreateForm detects login page when unauthenticated', () => {
  const loginHtml = `<html><body><form action="/login/" method="POST"><h1>Đăng nhập</h1></form></body></html>`;
  const parsed = parseStudy4CreateForm(loginHtml);
  assert.equal(parsed.isLoginPage, true);
  assert.equal(parsed.csrfToken, '');
  assert.deepEqual(parsed.lists, []);
});
