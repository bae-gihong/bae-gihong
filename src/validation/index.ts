export {
  MAX_CONTENT_LENGTH,
  MAX_NOTE_ID_LENGTH,
  MAX_TAGS,
  MAX_TAG_LENGTH,
  MAX_TITLE_LENGTH,
} from "../core/note_model.ts";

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
} from "./note_validator.ts";

export {
  validateClockTimestamp,
  validateCreateNoteRequest,
  validateDeleteNoteRequest,
  validateGeneratedNoteId,
  validateGetNoteRequest,
  validateListNotesRequest,
  validateUpdateNoteRequest,
} from "./service_validation.ts";
export type { UpdateNoteRequest } from "./service_validation.ts";
