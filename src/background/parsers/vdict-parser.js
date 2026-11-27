import { ERROR_CODES } from '../../shared/constants.js';
import { normalizePos, sanitizeText } from '../../shared/text-utils.js';
import { createDictionaryEntry, DictionaryError } from '../adapters/base-adapter.js';

const NAMED_ENTITIES = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '...',
  lsquo: "'",
  rsquo: "'",
  ldquo: '"',
  rdquo: '"',
});

export function decodeHtmlEntities(input) {
  if (!input) return '';
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, code) => {
    if (code[0] === '#') {
      const isHex = code[1] === 'x' || code[1] === 'X';
      const num = parseInt(isHex ? code.slice(2) : code.slice(1), isHex ? 16 : 10);
      if (!Number.isNaN(num) && num > 0 && num <= 0x10ffff) {
        return String.fromCodePoint(num);
      }
      return match;
    }
    return NAMED_ENTITIES[code] ?? match;
  });
}

export function stripHtmlTags(html) {
  if (!html) return '';
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const text = withoutScripts.replace(/<[^>]+>/g, '');
  return sanitizeText(decodeHtmlEntities(text));
}

function extractBalancedBlock(html, openTagRegex) {
  const match = openTagRegex.exec(html);
  if (!match) return '';

  const tagNameMatch = /^<([a-zA-Z0-9-]+)/.exec(match[0]);
  if (!tagNameMatch) return '';
  const tagName = tagNameMatch[1].toLowerCase();

  const startIdx = match.index + match[0].length;
  const tagTokenRe = new RegExp(`<(\\/)?${tagName}(?:\\s[^>]*)?>`, 'gi');
  tagTokenRe.lastIndex = startIdx;

  let depth = 1;
  let token;
  while ((token = tagTokenRe.exec(html)) !== null) {
    const isClosing = Boolean(token[1]);
    const isSelfClosing = token[0].endsWith('/>');
    if (isSelfClosing) continue;
    depth += isClosing ? -1 : 1;
    if (depth === 0) {
      return html.slice(startIdx, token.index);
    }
  }
  return html.slice(startIdx);
}

function extractAllBlocks(html, openTagRegex) {
  const blocks = [];
  const flags = openTagRegex.flags.includes('g') ? openTagRegex.flags : `${openTagRegex.flags}g`;
  const globalRe = new RegExp(openTagRegex.source, flags);

  let match;
  while ((match = globalRe.exec(html)) !== null) {
    const subHtml = html.slice(match.index);
    const singleRe = new RegExp(openTagRegex.source, openTagRegex.flags.replace('g', ''));
    const inner = extractBalancedBlock(subHtml, singleRe);
    blocks.push({ openTag: match[0], inner });
    if (inner.length > 0) {
      globalRe.lastIndex = match.index + match[0].length + inner.length;
    }
  }
  return blocks;
}

function parseExamples(sectionHtml) {
  const examples = [];
  const liBlocks = extractAllBlocks(sectionHtml, /<li\b[^>]*class="[^"]*\bexample\b[^"]*"[^>]*>/i);

  for (const { inner } of liBlocks) {
    const divBlocks = extractAllBlocks(inner, /<div\b[^>]*>/i);
    if (divBlocks.length === 0) {
      const plain = stripHtmlTags(inner);
      if (plain) examples.push({ en: plain, vi: '' });
      continue;
    }

    let en = '';
    let vi = '';
    for (const div of divBlocks) {
      const text = stripHtmlTags(div.inner);
      if (!text) continue;
      if (/\btranslation\b/i.test(div.openTag)) {
        vi = vi ? `${vi} ${text}` : text;
      } else if (!en) {
        en = text;
      }
    }
    if (en || vi) {
      examples.push({ en, vi });
    }
  }
  return examples;
}

function parseUnifiedDefinition(unifiedHtml) {
  const posList = [];
  const definitions = [];
  const examples = [];
  const notes = [];

  const senseSections = extractAllBlocks(
    unifiedHtml,
    /<section\b[^>]*class="[^"]*\bunified-senses\b[^"]*"[^>]*>/i
  );

  for (const { openTag, inner } of senseSections) {
    const dataPosMatch = /\bdata-pos="([^"]+)"/i.exec(openTag);
    if (dataPosMatch) {
      const mapped = normalizePos(dataPosMatch[1]);
      if (mapped) posList.push(mapped);
    } else {
      const h2Match = /<h2\b[^>]*class="[^"]*\bword-type\b[^"]*"[^>]*>([\s\S]*?)<\/h2>/i.exec(inner);
      if (h2Match) {
        const mapped = normalizePos(stripHtmlTags(h2Match[1]));
        if (mapped) posList.push(mapped);
      }
    }

    const meaningBlocks = extractAllBlocks(
      inner,
      /<div\b[^>]*class="[^"]*\bmeaning-value\b[^"]*"[^>]*>/i
    );
    for (const mb of meaningBlocks) {
      const text = stripHtmlTags(mb.inner);
      if (text) definitions.push(text);
    }

    examples.push(...parseExamples(inner));
  }

  const noteSections = extractAllBlocks(
    unifiedHtml,
    /<section\b[^>]*class="[^"]*\bunified-notes\b[^"]*"[^>]*>/i
  );
  for (const { inner } of noteSections) {
    const liMatches = extractAllBlocks(inner, /<li\b[^>]*>/i);
    for (const li of liMatches) {
      const text = stripHtmlTags(li.inner);
      if (text) notes.push(text);
    }
  }

  return { posList, definitions, examples, note: notes.join(' ') };
}

export function parseVdictHtml(html, queryWord) {
  if (typeof html !== 'string' || html.length < 100) {
    throw new DictionaryError(
      ERROR_CODES.PARSE_ERROR,
      'VDict trả về nội dung HTML rỗng hoặc quá ngắn.',
      { adapter: 'vdict', status: 200, detail: `HTML length=${html?.length || 0}` }
    );
  }

  const mainStart = html.indexOf('<main');
  const scope = mainStart >= 0 ? html.slice(mainStart) : html;

  const headingBlock = extractBalancedBlock(
    scope,
    /<div\b[^>]*class="[^"]*\bword-entry-heading\b[^"]*"[^>]*>/i
  );
  const h1Match = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(headingBlock || scope);
  const word = h1Match ? stripHtmlTags(h1Match[1]) : sanitizeText(queryWord);

  const ipaMatches = Array.from(
    scope.matchAll(/<span\b[^>]*class="[^"]*\bipa\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi)
  );
  const phonetics = Array.from(
    new Set(ipaMatches.map((m) => stripHtmlTags(m[1])).filter(Boolean))
  );
  const phonetic = phonetics.join(' ');

  const unifiedHtml = extractBalancedBlock(
    scope,
    /<div\b[^>]*id="unifiedDefinition"[^>]*>/i
  );

  if (unifiedHtml) {
    const parsed = parseUnifiedDefinition(unifiedHtml);
    if (parsed.definitions.length > 0) {
      return createDictionaryEntry({
        word: word || queryWord,
        phonetic,
        pos: parsed.posList,
        definitions: parsed.definitions,
        examples: parsed.examples,
        note: parsed.note,
        source: 'vdict',
      });
    }
  }

  // Fallback check: non-unified word-type-section or meaning-value
  const fallbackMeanings = extractAllBlocks(
    scope,
    /<div\b[^>]*class="[^"]*\bmeaning-value\b[^"]*"[^>]*>/i
  )
    .map((b) => stripHtmlTags(b.inner))
    .filter(Boolean);

  if (fallbackMeanings.length > 0) {
    return createDictionaryEntry({
      word: word || queryWord,
      phonetic,
      pos: [],
      definitions: fallbackMeanings,
      examples: parseExamples(scope),
      note: '',
      source: 'vdict',
    });
  }

  // Distinguish explicit "not found" message vs DOM structure change
  if (/không tìm thấy|not found|không có trong từ điển/i.test(scope)) {
    throw new DictionaryError(
      ERROR_CODES.NOT_FOUND,
      `Không tìm thấy từ "${queryWord}" trên VDict.`,
      { adapter: 'vdict', status: 200, detail: 'Trang VDict báo không tìm thấy từ.' }
    );
  }

  throw new DictionaryError(
    ERROR_CODES.PARSE_ERROR,
    `VDict: Không thể phân tích cấu trúc HTML cho "${queryWord}" (có thể VDict đã đổi DOM).`,
    {
      adapter: 'vdict',
      status: 200,
      detail: 'Không tìm thấy #unifiedDefinition hoặc .meaning-value hợp lệ trong <main>.',
    }
  );
}
