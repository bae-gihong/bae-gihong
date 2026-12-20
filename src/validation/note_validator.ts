import {
  DEFAULT_QUERY_LIMIT,
  DEFAULT_QUERY_ORDER,
  DEFAULT_QUERY_SORT,
  MAX_CONTENT_LENGTH,
  MAX_NOTE_ID_LENGTH,
  MAX_QUERY_LIMIT,
  MAX_TAGS,
  MAX_TAG_LENGTH,
  MAX_TITLE_LENGTH,
  NOTE_ID_PATTERN,
  NOTE_SORT_FIELDS,
  NOTE_SORT_ORDERS,
  isIsoTimestamp,
  normalizeContent,
  normalizeTag,
  normalizeTags,
  normalizeTitle,
  timestampToMillis,
} from "../core/note_model.ts";
import type { NoteTimestamps } from "../core/note_model.ts";
import type {
  Note,
  NoteDraft,
  NotePatch,
  NoteQuery,
  NoteSortField,
  SortOrder,
} from "../core/types.ts";
import { ValidationError } from "../errors/index.ts";
import { createValidationIssue } from "../errors/validation_errors.ts";
import type { ValidationIssue, ValidationIssueCode } from "../errors/validation_errors.ts";

export { MAX_CONTENT_LENGTH, MAX_NOTE_ID_LENGTH, MAX_TAGS, MAX_TAG_LENGTH, MAX_TITLE_LENGTH };
export const MAX_QUERY_TEXT_LENGTH = 200;

const DRAFT_FIELDS: ReadonlySet<string> = new Set(["title", "content", "tags"]);
const PATCH_FIELDS: ReadonlySet<string> = new Set(["title", "content", "tags"]);
const NOTE_FIELDS: ReadonlySet<string> = new Set([
  "id",
  "title",
  "content",
  "tags",
  "createdAt",
  "updatedAt",
]);
const TIMESTAMP_FIELDS: ReadonlySet<string> = new Set(["createdAt", "updatedAt"]);
const QUERY_FIELDS: ReadonlySet<string> = new Set([
  "text",
  "tag",
  "limit",
  "offset",
  "sort",
  "order",
]);

class IssueCollector {
  readonly issues: ValidationIssue[] = [];

  add(field: string, code: ValidationIssueCode, message: string): void {
    this.issues.push(createValidationIssue(field, message, code));
  }

  throwIfAny(message: string): void {
    if (this.issues.length > 0) {
      throw new ValidationError(this.issues, message);
    }
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function collectUnknownKeys(
  input: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  collector: IssueCollector,
): void {
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) {
      collector.add(key, "UNKNOWN_FIELD", `unknown field "${key}"`);
    }
  }
}

function readTitle(value: unknown, field: string, collector: IssueCollector): string | undefined {
  if (value === undefined) {
    collector.add(field, "REQUIRED", "title is required");
    return undefined;
  }
  if (typeof value !== "string") {
    collector.add(field, "INVALID_TYPE", "title must be a string");
    return undefined;
  }
  const normalized = normalizeTitle(value);
  if (normalized.length === 0) {
    collector.add(field, "EMPTY", "title must not be empty");
    return undefined;
  }
  if (normalized.length > MAX_TITLE_LENGTH) {
    collector.add(field, "TOO_LONG", `title must be at most ${MAX_TITLE_LENGTH} characters`);
    return undefined;
  }
  return normalized;
}

function readContent(value: unknown, field: string, collector: IssueCollector): string | undefined {
  if (typeof value !== "string") {
    collector.add(field, "INVALID_TYPE", "content must be a string");
    return undefined;
  }
  const normalized = normalizeContent(value);
  if (normalized.length > MAX_CONTENT_LENGTH) {
    collector.add(field, "TOO_LONG", `content must be at most ${MAX_CONTENT_LENGTH} characters`);
    return undefined;
  }
  return normalized;
}

function readTagValue(value: unknown, field: string, collector: IssueCollector): string | undefined {
  if (typeof value !== "string") {
    collector.add(field, "INVALID_TYPE", "tag must be a string");
    return undefined;
  }
  const tag = normalizeTag(value);
  if (tag.length === 0) {
    collector.add(field, "EMPTY", "tag must not be empty");
    return undefined;
  }
  if (tag.length > MAX_TAG_LENGTH) {
    collector.add(field, "TOO_LONG", `tag must be at most ${MAX_TAG_LENGTH} characters`);
    return undefined;
  }
  return tag;
}

function readTags(value: unknown, field: string, collector: IssueCollector): string[] | undefined {
  if (!Array.isArray(value)) {
    collector.add(field, "INVALID_TYPE", "tags must be an array of strings");
    return undefined;
  }
  if (value.length > MAX_TAGS) {
    collector.add(field, "TOO_MANY_ITEMS", `tags must contain at most ${MAX_TAGS} items`);
    return undefined;
  }
  const tags: string[] = [];
  let valid = true;
  for (let index = 0; index < value.length; index += 1) {
    const tag = readTagValue(value[index], `${field}[${index}]`, collector);
    if (tag === undefined) {
      valid = false;
      continue;
    }
    tags.push(tag);
  }
  return valid ? normalizeTags(tags) : undefined;
}

function readId(value: unknown, field: string, collector: IssueCollector): string | undefined {
  if (value === undefined) {
    collector.add(field, "REQUIRED", "note id is required");
    return undefined;
  }
  if (typeof value !== "string") {
    collector.add(field, "INVALID_TYPE", "note id must be a string");
    return undefined;
  }
  const id = value.trim();
  if (id.length === 0) {
    collector.add(field, "EMPTY", "note id must not be empty");
    return undefined;
  }
  if (id.length > MAX_NOTE_ID_LENGTH) {
    collector.add(
      field,
      "TOO_LONG",
      `note id must be at most ${MAX_NOTE_ID_LENGTH} characters`,
    );
    return undefined;
  }
  if (!NOTE_ID_PATTERN.test(id)) {
    collector.add(
      field,
      "INVALID_FORMAT",
      "note id must start with a letter or digit and contain only letters, digits, '.', '_', ':', '-'",
    );
    return undefined;
  }
  return id;
}

function readTimestamp(
  value: unknown,
  field: string,
  collector: IssueCollector,
): string | undefined {
  if (value === undefined) {
    collector.add(field, "REQUIRED", `${field} is required`);
    return undefined;
  }
  if (typeof value !== "string") {
    collector.add(field, "INVALID_TYPE", `${field} must be a string`);
    return undefined;
  }
  const timestamp = value.trim();
  if (timestamp.length === 0) {
    collector.add(field, "EMPTY", `${field} must not be empty`);
    return undefined;
  }
  if (!isIsoTimestamp(timestamp)) {
    collector.add(field, "INVALID_FORMAT", `${field} must be an ISO 8601 timestamp`);
    return undefined;
  }
  return timestamp;
}

function checkTimestampOrder(
  timestamps: { createdAt: string | undefined; updatedAt: string | undefined },
  collector: IssueCollector,
): void {
  if (timestamps.createdAt === undefined || timestamps.updatedAt === undefined) {
    return;
  }
  if (timestampToMillis(timestamps.updatedAt) < timestampToMillis(timestamps.createdAt)) {
    collector.add("updatedAt", "OUT_OF_RANGE", "updatedAt must not be earlier than createdAt");
  }
}

function runFieldValidation<T>(
  message: string,
  read: (collector: IssueCollector) => T | undefined,
): T {
  const collector = new IssueCollector();
  const value = read(collector);
  if (value === undefined) {
    throw new ValidationError(collector.issues, message);
  }
  return value;
}

/** Validate a single note title: required, non-blank and bounded in length. */
export function validateNoteTitle(input: unknown, field = "title"): string {
  return runFieldValidation("Invalid note title", (collector) =>
    readTitle(input, field, collector),
  );
}

/** Validate a single note content string; empty content is allowed. */
export function validateNoteContent(input: unknown, field = "content"): string {
  const collector = new IssueCollector();
  const content = readContent(input, field, collector);
  if (content === undefined) {
    throw new ValidationError(collector.issues, "Invalid note content");
  }
  return content;
}

/** Validate a single tag value: non-blank and bounded in length. */
export function validateNoteTag(input: unknown, field = "tag"): string {
  const collector = new IssueCollector();
  const tag = readTagValue(input, field, collector);
  if (tag === undefined) {
    throw new ValidationError(collector.issues, "Invalid note tag");
  }
  return tag;
}

/** Validate a tag list: array of valid tags, bounded by count, deduplicated. */
export function validateNoteTags(input: unknown, field = "tags"): string[] {
  const collector = new IssueCollector();
  if (input === undefined) {
    collector.add(field, "REQUIRED", "tags is required");
    throw new ValidationError(collector.issues, "Invalid note tags");
  }
  const tags = readTags(input, field, collector);
  if (tags === undefined) {
    throw new ValidationError(collector.issues, "Invalid note tags");
  }
  return tags;
}

/** Validate a note identifier: trimmed, non-empty, bounded and format-checked. */
export function validateNoteId(input: unknown): string {
  const collector = new IssueCollector();
  const id = readId(input, "id", collector);
  if (id === undefined) {
    throw new ValidationError(collector.issues, "Invalid note id");
  }
  return id;
}

/** Validate an ISO 8601 timestamp string with a timezone designator. */
export function validateTimestamp(input: unknown, field = "timestamp"): string {
  const collector = new IssueCollector();
  const timestamp = readTimestamp(input, field, collector);
  if (timestamp === undefined) {
    throw new ValidationError(collector.issues, "Invalid timestamp");
  }
  return timestamp;
}

/**
 * Validate a `{ createdAt, updatedAt }` pair.
 * Both fields are required ISO 8601 timestamps and `updatedAt` must not precede `createdAt`.
 */
export function validateNoteTimestamps(input: unknown): NoteTimestamps {
  if (!isPlainObject(input)) {
    throw new ValidationError(
      [createValidationIssue("timestamps", "timestamps must be an object", "INVALID_TYPE")],
      "Invalid note timestamps",
    );
  }
  const collector = new IssueCollector();
  collectUnknownKeys(input, TIMESTAMP_FIELDS, collector);

  const createdAt = readTimestamp(input.createdAt, "createdAt", collector);
  const updatedAt = readTimestamp(input.updatedAt, "updatedAt", collector);
  checkTimestampOrder({ createdAt, updatedAt }, collector);

  collector.throwIfAny("Invalid note timestamps");
  return { createdAt: createdAt as string, updatedAt: updatedAt as string };
}

/**
 * Validate a complete persisted note record: identifier, title, content, tags
 * and timestamps. Used when loading untrusted records from storage layers.
 */
export function validateNoteRecord(input: unknown): Note {
  if (!isPlainObject(input)) {
    throw new ValidationError(
      [createValidationIssue("note", "note must be an object", "INVALID_TYPE")],
      "Invalid note record",
    );
  }
  const collector = new IssueCollector();
  collectUnknownKeys(input, NOTE_FIELDS, collector);

  const id = readId(input.id, "id", collector);
  const title = readTitle(input.title, "title", collector);

  let content = "";
  if (input.content !== undefined) {
    const parsed = readContent(input.content, "content", collector);
    if (parsed !== undefined) {
      content = parsed;
    }
  }

  let tags: string[] = [];
  if (input.tags !== undefined) {
    const parsed = readTags(input.tags, "tags", collector);
    if (parsed !== undefined) {
      tags = parsed;
    }
  }

  const createdAt = readTimestamp(input.createdAt, "createdAt", collector);
  const updatedAt = readTimestamp(input.updatedAt, "updatedAt", collector);
  checkTimestampOrder({ createdAt, updatedAt }, collector);

  collector.throwIfAny("Invalid note record");
  return {
    id: id as string,
    title: title as string,
    content,
    tags,
    createdAt: createdAt as string,
    updatedAt: updatedAt as string,
  };
}

/** Validate and normalize untrusted input for creating a note. */
export function validateNoteDraft(input: unknown): NoteDraft {
  if (!isPlainObject(input)) {
    throw new ValidationError(
      [createValidationIssue("draft", "note draft must be an object", "INVALID_TYPE")],
      "Invalid note draft",
    );
  }
  const collector = new IssueCollector();
  collectUnknownKeys(input, DRAFT_FIELDS, collector);

  const title = readTitle(input.title, "title", collector);

  let content = "";
  if (input.content !== undefined) {
    const parsed = readContent(input.content, "content", collector);
    if (parsed !== undefined) {
      content = parsed;
    }
  }

  let tags: string[] = [];
  if (input.tags !== undefined) {
    const parsed = readTags(input.tags, "tags", collector);
    if (parsed !== undefined) {
      tags = parsed;
    }
  }

  collector.throwIfAny("Invalid note draft");

  return { title: title ?? "", content, tags };
}

/** Validate and normalize untrusted input for partially updating a note. */
export function validateNotePatch(input: unknown): NotePatch {
  if (!isPlainObject(input)) {
    throw new ValidationError(
      [createValidationIssue("patch", "note patch must be an object", "INVALID_TYPE")],
      "Invalid note patch",
    );
  }
  const collector = new IssueCollector();
  collectUnknownKeys(input, PATCH_FIELDS, collector);

  const hasTitle = Object.hasOwn(input, "title");
  const hasContent = Object.hasOwn(input, "content");
  const hasTags = Object.hasOwn(input, "tags");

  if (!hasTitle && !hasContent && !hasTags) {
    collector.add("patch", "REQUIRED", "patch must include at least one of: title, content, tags");
    collector.throwIfAny("Invalid note patch");
  }

  const patch: NotePatch = {};
  if (hasTitle) {
    const title = readTitle(input.title, "title", collector);
    if (title !== undefined) {
      patch.title = title;
    }
  }
  if (hasContent) {
    const content = readContent(input.content, "content", collector);
    if (content !== undefined) {
      patch.content = content;
    }
  }
  if (hasTags) {
    const tags = readTags(input.tags, "tags", collector);
    if (tags !== undefined) {
      patch.tags = tags;
    }
  }

  collector.throwIfAny("Invalid note patch");
  return patch;
}

/** Validate and normalize untrusted input for listing/searching notes. */
export function validateNoteQuery(input: unknown = {}): NoteQuery {
  if (!isPlainObject(input)) {
    throw new ValidationError(
      [createValidationIssue("query", "note query must be an object", "INVALID_TYPE")],
      "Invalid note query",
    );
  }
  const collector = new IssueCollector();
  collectUnknownKeys(input, QUERY_FIELDS, collector);

  const query: NoteQuery = {
    limit: DEFAULT_QUERY_LIMIT,
    offset: 0,
    sort: DEFAULT_QUERY_SORT,
    order: DEFAULT_QUERY_ORDER,
  };

  if (input.text !== undefined) {
    if (typeof input.text !== "string") {
      collector.add("text", "INVALID_TYPE", "text must be a string");
    } else {
      const text = input.text.trim();
      if (text.length > MAX_QUERY_TEXT_LENGTH) {
        collector.add(
          "text",
          "TOO_LONG",
          `text must be at most ${MAX_QUERY_TEXT_LENGTH} characters`,
        );
      } else if (text.length > 0) {
        query.text = text;
      }
    }
  }

  if (input.tag !== undefined) {
    const tag = readTagValue(input.tag, "tag", collector);
    if (tag !== undefined) {
      query.tag = tag;
    }
  }

  if (input.limit !== undefined) {
    if (typeof input.limit !== "number" || !Number.isInteger(input.limit)) {
      collector.add("limit", "INVALID_TYPE", "limit must be an integer");
    } else if (input.limit < 1 || input.limit > MAX_QUERY_LIMIT) {
      collector.add("limit", "OUT_OF_RANGE", `limit must be between 1 and ${MAX_QUERY_LIMIT}`);
    } else {
      query.limit = input.limit;
    }
  }

  if (input.offset !== undefined) {
    if (typeof input.offset !== "number" || !Number.isInteger(input.offset)) {
      collector.add("offset", "INVALID_TYPE", "offset must be an integer");
    } else if (input.offset < 0) {
      collector.add("offset", "OUT_OF_RANGE", "offset must be greater than or equal to 0");
    } else {
      query.offset = input.offset;
    }
  }

  if (input.sort !== undefined) {
    if (typeof input.sort !== "string" || !SORT_FIELDS.includes(input.sort as NoteSortField)) {
      collector.add("sort", "INVALID_FORMAT", `sort must be one of: ${SORT_FIELDS.join(", ")}`);
    } else {
      query.sort = input.sort as NoteSortField;
    }
  }

  if (input.order !== undefined) {
    if (typeof input.order !== "string" || !SORT_ORDERS.includes(input.order as SortOrder)) {
      collector.add("order", "INVALID_FORMAT", `order must be one of: ${SORT_ORDERS.join(", ")}`);
    } else {
      query.order = input.order as SortOrder;
    }
  }

  collector.throwIfAny("Invalid note query");
  return query;
}
