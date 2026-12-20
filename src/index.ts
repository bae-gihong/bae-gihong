export {
  AppError,
  ConflictError,
  NotFoundError,
  ServiceError,
  StorageError,
  ValidationError,
  createStorageErrorDetails,
  createValidationIssue,
  formatValidationIssues,
  isAppError,
  isConflictError,
  isFileNotFoundError,
  isNotFoundError,
  isServiceError,
  isStorageError,
  isValidationError,
  mapServiceError,
  serializeError,
  wrapStorageError,
} from "./errors/index.ts";
export type {
  AppErrorCode,
  AppErrorOptions,
  ApplicationErrorOptions,
  SerializedError,
  ServiceErrorContext,
  ServiceErrorOptions,
  StorageErrorDetails,
  StorageErrorOptions,
  StorageErrorReason,
  StorageOperation,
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
  NOTE_SORT_FIELDS,
  NOTE_SORT_ORDERS,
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
  validateClockTimestamp,
  validateCreateNoteRequest,
  validateDeleteNoteRequest,
  validateGeneratedNoteId,
  validateGetNoteRequest,
  validateListNotesRequest,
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
  validateUpdateNoteRequest,
} from "./validation/index.ts";
export type { UpdateNoteRequest } from "./validation/index.ts";

export {
  FileNoteRepository,
  InMemoryNoteRepository,
  NOTES_FILE_VERSION,
  cloneCheckedNotes,
  cloneNotes,
  createNoteRepository,
  createTempFilePath,
  isNoteLike,
} from "./storage/index.ts";
export type {
  CreateNoteRepositoryOptions,
  NoteCollectionCheckOptions,
  NoteRepository,
} from "./storage/index.ts";

export { NoteService, createRandomIdGenerator, systemClock } from "./service/note-service.ts";
export type { NoteServiceOptions } from "./service/note-service.ts";

export {
  ConfigError,
  ENV_VARS,
  MAX_NOTES_FILE_PATH_LENGTH,
  defaultConfig,
  isConfigError,
  resolveCliConfig,
} from "./config/index.ts";
export type {
  AppConfig,
  CliConfigOverrides,
  CliQueryConfig,
  ConfigErrorOptions,
  ResolveCliConfigOptions,
} from "./config/index.ts";

export {
  CLI_EXIT_CODES,
  CliUsageError,
  ERROR_STATUS_CODES,
  classifyError,
  formatCliError,
  isCliUsageError,
  writeCliError,
} from "./interfaces/error_handler.ts";
export type {
  CliErrorCategory,
  CliErrorWriter,
  CliExitCode,
  FormattedCliError,
} from "./interfaces/error_handler.ts";
export { HELP_TEXT, parseCliArgs } from "./interfaces/cli/index.ts";
export type {
  CliCommand,
  CliIo,
  CliTextWriter,
  ParsedCliArgs,
  RunCliOptions,
} from "./interfaces/cli/index.ts";
export { runCli } from "./interfaces/cli/index.ts";
