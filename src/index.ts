export {
  AppError,
  ConflictError,
  NotFoundError,
  StorageError,
  ValidationError,
  createValidationIssue,
  formatValidationIssues,
  isAppError,
  serializeError,
} from "./errors/index.ts";
export type {
  AppErrorCode,
  AppErrorOptions,
  SerializedError,
  ValidationErrorDetails,
  ValidationIssue,
  ValidationIssueCode,
} from "./errors/index.ts";

export {
  DEFAULT_QUERY_LIMIT,
  DEFAULT_QUERY_ORDER,
  DEFAULT_QUERY_SORT,
  ISO_TIMESTAMP_PATTERN,
  MAX_CONTENT_LENGTH,
  MAX_NOTE_ID_LENGTH,
  MAX_QUERY_LIMIT,
  MAX_TAGS,
  MAX_TAG_LENGTH,
  MAX_TITLE_LENGTH,
  NOTE_ID_PATTERN,
  applyNotePatch,
  cloneNote,
  createNote,
  createNoteTimestamps,
  isIsoTimestamp,
  matchesQuery,
  normalizeContent,
  normalizeTag,
  normalizeTags,
  normalizeTitle,
  queryNotes,
  sortNotes,
  timestampToMillis,
  updateNoteTimestamps,
} from "./core/note.ts";
export type { NoteTimestamps } from "./core/note.ts";
export type {
  Clock,
  IdGenerator,
  Note,
  NoteDraft,
  NotePage,
  NotePatch,
  NoteQuery,
  NoteSortField,
  SortOrder,
} from "./core/types.ts";

export {
  MAX_QUERY_TEXT_LENGTH,
  validateNoteContent,
  validateNoteDraft,
  validateNoteId,
  validateNotePatch,
  validateNoteQuery,
  validateNoteRecord,
  validateNoteTag,
  validateNoteTags,
  validateNoteTitle,
  validateNoteTimestamps,
  validateTimestamp,
} from "./validation/index.ts";

export { FileNoteRepository, NOTES_FILE_VERSION } from "./storage/file.ts";
export { InMemoryNoteRepository } from "./storage/memory.ts";
export type { NoteRepository } from "./storage/repository.ts";

export { NoteService, createRandomIdGenerator, systemClock } from "./service/note-service.ts";
export type { NoteServiceOptions } from "./service/note-service.ts";
