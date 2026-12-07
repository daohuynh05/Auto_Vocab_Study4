export const MSG = Object.freeze({
  LOOKUP_WORD: 'LOOKUP_WORD',
  PREFETCH_WORD: 'PREFETCH_WORD',
  SAVE_HISTORY: 'SAVE_HISTORY',
  UPDATE_HISTORY_ITEM: 'UPDATE_HISTORY_ITEM',
  GET_HISTORY: 'GET_HISTORY',
  DELETE_HISTORY_ITEM: 'DELETE_HISTORY_ITEM',
  CLEAR_HISTORY: 'CLEAR_HISTORY',
  IMPORT_HISTORY: 'IMPORT_HISTORY',
  STUDY4_SEND_DRAFT: 'STUDY4_SEND_DRAFT',
  STUDY4_FILL_FLASHCARD: 'STUDY4_FILL_FLASHCARD',
  STUDY4_CLEAR_DRAFT: 'STUDY4_CLEAR_DRAFT',
  STUDY4_GET_LISTS: 'STUDY4_GET_LISTS',
  STUDY4_DIRECT_SAVE: 'STUDY4_DIRECT_SAVE',
  STUDY4_BATCH_SAVE: 'STUDY4_BATCH_SAVE',
  EXAM_UPSERT_ATTEMPT: 'EXAM_UPSERT_ATTEMPT',
  EXAM_GET_LOGS: 'EXAM_GET_LOGS',
  EXAM_MARK_REVIEWED: 'EXAM_MARK_REVIEWED',
  EXAM_DELETE_ATTEMPT: 'EXAM_DELETE_ATTEMPT',
  EXAM_IMPORT_LOGS: 'EXAM_IMPORT_LOGS',
  GEMINI_TEST_KEY: 'GEMINI_TEST_KEY',
  GEMINI_LIST_MODELS: 'GEMINI_LIST_MODELS',
  OPEN_OPTIONS: 'OPEN_OPTIONS',
  CLEAR_CACHE: 'CLEAR_CACHE',
  GET_STATS: 'GET_STATS',
});

export const STORAGE_KEYS = Object.freeze({
  SETTINGS: 'vdict_settings',
  SECRETS: 'vdict_secrets',
  HISTORY: 'vdict_history',
  EXAM_LOGS: 'vdict_exam_logs',
  EXAM_LAST_NOTIFIED: 'vdict_exam_last_notified',
  CACHE_INDEX: 'vdict_cache_index',
  CACHE_PREFIX: 'vdict_cache:',
  STUDY4_DRAFT: 'vdict_study4_draft',
});

export const ERROR_CODES = Object.freeze({
  INVALID_QUERY: 'INVALID_QUERY',
  NETWORK_ERROR: 'NETWORK_ERROR',
  TIMEOUT: 'TIMEOUT',
  HTTP_STATUS_ERROR: 'HTTP_STATUS_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  PARSE_ERROR: 'PARSE_ERROR',
  API_KEY_MISSING: 'API_KEY_MISSING',
  RATE_LIMITED: 'RATE_LIMITED',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  CSRF_ERROR: 'CSRF_ERROR',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
});

export const TRIGGER_MODES = Object.freeze({
  SELECTION: 'selection',
  KEY_MODIFIER: 'key_modifier',
  FLOATING_ICON: 'floating_icon',
});

export const DEFAULT_SETTINGS = Object.freeze({
  triggerMode: TRIGGER_MODES.FLOATING_ICON,
  modifierKey: 'Alt', // 'Alt' | 'Ctrl' | 'Shift'
  hoverPrefetch: true,
  enableOnInputs: false,
  autoSaveHistory: false,
  study4AutoFillModal: false, // Cách B (chủ động) làm mặc định; bật = Cách A (tự động)
  study4DefaultListId: '',
  ttsAccent: 'en-US', // 'en-US' | 'en-GB'
  csvNoteFormat: 'pos_and_note', // 'pos_and_note' | 'note_only' | 'pos_only'
  cacheTtlDays: 7,
  enableFallbackAdapter: false,
  geminiModel: 'gemini-3.8-flash',
  geminiFallbackModels: 'gemini-3.6-flash, gemini-3.5-flash-lite',
  enableGeminiForPhrases: true,
  enableGeminiFallback: true,
  enableGoogleTranslateSafetyNet: true,
  autoLogStudy4Exams: true,
  enableExamReminder: true,
  disabledDomains: ['docs.google.com'],
});

export const CACHE_LIMITS = Object.freeze({
  L1_MAX_ENTRIES: 30,
  L2_MAX_ENTRIES: 100,
  L3_MAX_ENTRIES: 500,
  CLEANUP_WRITE_THRESHOLD: 20,
  DEFAULT_TIMEOUT_MS: 8000,
  RETRY_DELAY_MS: 400,
});

export const POS_MAP = Object.freeze({
  noun: 'N',
  verb: 'V',
  adjective: 'ADJ',
  adverb: 'ADV',
  preposition: 'PREP',
  conjunction: 'CONJ',
  pronoun: 'PRON',
  interjection: 'INTERJ',
  determiner: 'DET',
  article: 'ART',
  'danh từ': 'N',
  'động từ': 'V',
  'ngoại động từ': 'V',
  'nội động từ': 'V',
  'tính từ': 'ADJ',
  'trạng từ': 'ADV',
  'phó từ': 'ADV',
  'giới từ': 'PREP',
  'liên từ': 'CONJ',
  'đại từ': 'PRON',
  'thán từ': 'INTERJ',
});

export const CSV_HEADERS = Object.freeze([
  'Từ mới',
  'Định Nghĩa',
  'Ví dụ 1',
  'Ví dụ 2',
  'Phiên Âm',
  'Ghi Chú',
]);
