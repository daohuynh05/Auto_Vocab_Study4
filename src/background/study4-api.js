import { CACHE_LIMITS, ERROR_CODES } from '../shared/constants.js';
import { formatStudy4Examples, sanitizeText } from '../shared/text-utils.js';
import { decodeHtmlEntities } from './parsers/vdict-parser.js';

const STUDY4_CREATE_BASE = 'https://study4.com/flashcards/terms/create/';
const LIST_CACHE_TTL_MS = 5 * 60 * 1000;

let cachedMeta = null;

function buildCreateUrl(word = '') {
  const params = new URLSearchParams({
    view: 'clean',
    term: word,
    definition: '',
    result: 'json',
  });
  return `${STUDY4_CREATE_BASE}?${params.toString()}`;
}

export function parseStudy4CreateForm(html) {
  if (typeof html !== 'string' || !html.trim()) {
    return { csrfToken: '', lists: [], isLoginPage: false };
  }

  const isLoginPage =
    /action=['"][^'"]*\/login/i.test(html) ||
    (/đăng nhập/i.test(html) && !/name=['"]term_list['"]/i.test(html));

  const csrfMatch =
    /<input\b[^>]*name=['"]csrfmiddlewaretoken['"][^>]*value=['"]([^'"]+)['"]/i.exec(html) ||
    /<input\b[^>]*value=['"]([^'"]+)['"][^>]*name=['"]csrfmiddlewaretoken['"]/i.exec(html);
  const csrfToken = csrfMatch ? csrfMatch[1].trim() : '';

  const selectMatch = /<select\b[^>]*name=['"]term_list['"][^>]*>([\s\S]*?)<\/select>/i.exec(html);
  const lists = [];

  if (selectMatch) {
    const optionRe = /<option\b[^>]*value=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/option>/gi;
    let m;
    while ((m = optionRe.exec(selectMatch[1])) !== null) {
      const id = sanitizeText(m[1]);
      const name = sanitizeText(decodeHtmlEntities(m[2].replace(/<[^>]+>/g, '')));
      if (id && name) {
        lists.push({ id, name });
      }
    }
  }

  return { csrfToken, lists, isLoginPage };
}

export async function fetchStudy4Meta({ forceRefresh = false, word = '' } = {}) {
  if (!forceRefresh && cachedMeta && Date.now() - cachedMeta.fetchedAt < LIST_CACHE_TTL_MS) {
    return { ok: true, ...cachedMeta };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CACHE_LIMITS.DEFAULT_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(buildCreateUrl(word), {
      method: 'GET',
      credentials: 'include',
      redirect: 'follow',
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    return {
      ok: false,
      error: {
        code: err?.name === 'AbortError' ? ERROR_CODES.TIMEOUT : ERROR_CODES.NETWORK_ERROR,
        message: 'Không thể kết nối tới Study4 để lấy danh sách List từ.',
        detail: err?.message || 'Fetch error',
      },
    };
  } finally {
    clearTimeout(timer);
  }

  if (response.url && /\/login/i.test(response.url)) {
    cachedMeta = null;
    return {
      ok: false,
      error: {
        code: ERROR_CODES.AUTH_REQUIRED,
        message: 'Bạn chưa đăng nhập Study4 trên Chrome.',
        detail: `Redirected to ${response.url}`,
      },
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      error: {
        code: ERROR_CODES.HTTP_STATUS_ERROR,
        message: `Study4 trả về lỗi HTTP ${response.status}.`,
        status: response.status,
      },
    };
  }

  const html = await response.text();
  const parsed = parseStudy4CreateForm(html);

  if (parsed.isLoginPage || !parsed.csrfToken) {
    cachedMeta = null;
    return {
      ok: false,
      error: {
        code: ERROR_CODES.AUTH_REQUIRED,
        message: 'Vui lòng đăng nhập tài khoản Study4 trên Chrome trước khi lưu trực tiếp.',
        detail: 'Không tìm thấy csrfmiddlewaretoken trong form Study4.',
      },
    };
  }

  cachedMeta = {
    csrfToken: parsed.csrfToken,
    lists: parsed.lists,
    fetchedAt: Date.now(),
  };

  return { ok: true, ...cachedMeta };
}

async function postFlashcardOnce(entry, termListId, csrfToken) {
  const formData = new FormData();
  const defText = Array.isArray(entry.definitions)
    ? entry.definitions.join('; ')
    : sanitizeText(entry.definitions || '');
  const posText = Array.isArray(entry.pos)
    ? entry.pos.join(', ')
    : sanitizeText(entry.pos || '');
  const exText = formatStudy4Examples(entry.examples || [], 10);

  formData.append('csrfmiddlewaretoken', csrfToken);
  formData.append('term_list_title', '');
  formData.append('term_list_description', '');
  formData.append('term_list', String(termListId));
  formData.append('name', sanitizeText(entry.word || ''));
  formData.append('definition', defText);
  formData.append('part_of_speech', posText);
  formData.append('pronunciation', sanitizeText(entry.phonetic || ''));
  formData.append('examples', exText);
  formData.append('note', sanitizeText(entry.note || ''));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CACHE_LIMITS.DEFAULT_TIMEOUT_MS);

  try {
    const response = await fetch(buildCreateUrl(entry.word || ''), {
      method: 'POST',
      credentials: 'include',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: formData,
    });

    if (response.url && /\/login/i.test(response.url)) {
      return {
        ok: false,
        error: {
          code: ERROR_CODES.AUTH_REQUIRED,
          message: 'Phiên đăng nhập Study4 đã hết hạn. Vui lòng đăng nhập lại.',
        },
      };
    }

    if (response.status === 403) {
      return {
        ok: false,
        retryCsrf: true,
        error: {
          code: ERROR_CODES.CSRF_ERROR,
          message: 'Study4 từ chối CSRF token (HTTP 403).',
          status: 403,
        },
      };
    }

    const rawText = await response.text();
    let json = null;
    try {
      json = JSON.parse(rawText);
    } catch {
      // Response may be HTML validation error
    }

    if (response.ok && json?.data?.id) {
      return {
        ok: true,
        id: json.data.id,
        termListId: String(termListId),
      };
    }

    return {
      ok: false,
      error: {
        code: response.ok ? ERROR_CODES.VALIDATION_ERROR : ERROR_CODES.HTTP_STATUS_ERROR,
        message: json?.message || json?.error || `Lưu lên Study4 thất bại (HTTP ${response.status}).`,
        status: response.status,
        detail: rawText.slice(0, 240),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: {
        code: err?.name === 'AbortError' ? ERROR_CODES.TIMEOUT : ERROR_CODES.NETWORK_ERROR,
        message: 'Lỗi kết nối mạng khi lưu flashcard lên Study4.',
        detail: err?.message || 'Fetch POST error',
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function directSaveToStudy4(entry, preferredListId = '') {
  if (!entry?.word) {
    return {
      ok: false,
      error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'Thiếu từ vựng để lưu.' },
    };
  }

  let meta = await fetchStudy4Meta({ forceRefresh: false, word: entry.word });
  if (!meta.ok) return meta;

  const targetListId =
    preferredListId && meta.lists.some((l) => l.id === String(preferredListId))
      ? String(preferredListId)
      : meta.lists[0]?.id;

  if (!targetListId) {
    return {
      ok: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Tài khoản Study4 chưa có List từ nào. Hãy tạo ít nhất 1 list trên Study4.',
      },
    };
  }

  let result = await postFlashcardOnce(entry, targetListId, meta.csrfToken);

  // Automatic 1x CSRF refresh retry if Study4 returns 403
  if (!result.ok && result.retryCsrf) {
    cachedMeta = null;
    meta = await fetchStudy4Meta({ forceRefresh: true, word: entry.word });
    if (!meta.ok) return meta;
    result = await postFlashcardOnce(entry, targetListId, meta.csrfToken);
  }

  if (result.ok) {
    const listObj = meta.lists.find((l) => l.id === targetListId);
    return {
      ...result,
      listName: listObj?.name || '',
    };
  }
  return result;
}
