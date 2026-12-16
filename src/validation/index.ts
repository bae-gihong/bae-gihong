import {
  DEFAULT_QUERY_LIMIT,
  DEFAULT_QUERY_ORDER,
  DEFAULT_QUERY_SORT,
  MAX_QUERY_LIMIT,
  normalizeContent,
  normalizeTag,
  normalizeTags,
  normalizeTitle,
} from "../core/note.ts";
import type {
  NoteDraft,
  NotePatch,
  NoteQuery,
  NoteSortField,
  SortOrder,
} from "../core/types.ts";
import { ValidationError } from "../errors/index.ts";
import type { ValidationIssue } from "../errors/index.ts";

export const MAX_TITLE_LENGTH = 200;
export const MAX_CONTENT_LENGTH = 20_000;
export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 32;
export const MAX_QUERY_TEXT_LENGTH = 200;
export const MAX_NOTE_ID_LENGTH = 128;

const DRAFT_FIELDS: ReadonlySet<string> = new Set(["title", "content", "tags"]);
const PATCH_FIELDS: ReadonlySet<string> = new Set(["title", "content", "tags"]);
const QUERY_FIELDS: ReadonlySet<string> = new Set([
  "text",
  "tag",
  "limit",
  "offset",
  "sort",
  "order",
]);
const SORT_FIELDS: readonly NoteSortField[] = ["createdAt", "updatedAt", "title"];
const SORT_ORDERS: readonly SortOrder[] = ["asc", "desc"];

class IssueCollector {
  readonly issues: ValidationIssue[] = [];

  add(field: string, message: string): void {
    this.issues.push({ field, message });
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
      collector.add(key, `unknown field "${key}"`);
    }
  }
}

function readTitle(value: unknown, field: string, collector: IssueCollector): string | undefined {
  if (value === undefined) {
    collector.add(field, "title is required");
    return undefined;
  }
  if (typeof value !== "string") {
    collector.add(field, "title must be a string");
    return undefined;
  }
  const normalized = normalizeTitle(value);
  if (normalized.length === 0) {
    collector.add(field, "title must not be empty");
    return undefined;
  }
  if (normalized.length > MAX_TITLE_LENGTH) {
    collector.add(field, `title must be at most ${MAX_TITLE_LENGTH} characters`);
    return undefined;
  }
  return normalized;
}

function readContent(value: unknown, field: string, collector: IssueCollector): string | undefined {
  if (typeof value !== "string") {
    collector.add(field, "content must be a string");
    return undefined;
  }
  const normalized = normalizeContent(value);
  if (normalized.length > MAX_CONTENT_LENGTH) {
    collector.add(field, `content must be at most ${MAX_CONTENT_LENGTH} characters`);
    return undefined;
  }
  return normalized;
}

function readTagValue(value: unknown, field: string, collector: IssueCollector): string | undefined {
  if (typeof value !== "string") {
    collector.add(field, "tag must be a string");
    return undefined;
  }
  const tag = normalizeTag(value);
  if (tag.length === 0) {
    collector.add(field, "tag must not be empty");
    return undefined;
  }
  if (tag.length > MAX_TAG_LENGTH) {
    collector.add(field, `tag must be at most ${MAX_TAG_LENGTH} characters`);
    return undefined;
  }
  return tag;
}

function readTags(value: unknown, field: string, collector: IssueCollector): string[] | undefined {
  if (!Array.isArray(value)) {
    collector.add(field, "tags must be an array of strings");
    return undefined;
  }
  if (value.length > MAX_TAGS) {
    collector.add(field, `tags must contain at most ${MAX_TAGS} items`);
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

/** Validate and normalize untrusted input for creating a note. */
export function validateNoteDraft(input: unknown): NoteDraft {
  if (!isPlainObject(input)) {
    throw new ValidationError(
      [{ field: "draft", message: "note draft must be an object" }],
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
      [{ field: "patch", message: "note patch must be an object" }],
      "Invalid note patch",
    );
  }
  const collector = new IssueCollector();
  collectUnknownKeys(input, PATCH_FIELDS, collector);

  const hasTitle = Object.hasOwn(input, "title");
  const hasContent = Object.hasOwn(input, "content");
  const hasTags = Object.hasOwn(input, "tags");

  if (!hasTitle && !hasContent && !hasTags) {
    collector.add("patch", "patch must include at least one of: title, content, tags");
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
      [{ field: "query", message: "note query must be an object" }],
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
      collector.add("text", "text must be a string");
    } else {
      const text = input.text.trim();
      if (text.length > MAX_QUERY_TEXT_LENGTH) {
        collector.add("text", `text must be at most ${MAX_QUERY_TEXT_LENGTH} characters`);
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
      collector.add("limit", "limit must be an integer");
    } else if (input.limit < 1 || input.limit > MAX_QUERY_LIMIT) {
      collector.add("limit", `limit must be between 1 and ${MAX_QUERY_LIMIT}`);
    } else {
      query.limit = input.limit;
    }
  }

  if (input.offset !== undefined) {
    if (typeof input.offset !== "number" || !Number.isInteger(input.offset)) {
      collector.add("offset", "offset must be an integer");
    } else if (input.offset < 0) {
      collector.add("offset", "offset must be greater than or equal to 0");
    } else {
      query.offset = input.offset;
    }
  }

  if (input.sort !== undefined) {
    if (typeof input.sort !== "string" || !SORT_FIELDS.includes(input.sort as NoteSortField)) {
      collector.add("sort", `sort must be one of: ${SORT_FIELDS.join(", ")}`);
    } else {
      query.sort = input.sort as NoteSortField;
    }
  }

  if (input.order !== undefined) {
    if (typeof input.order !== "string" || !SORT_ORDERS.includes(input.order as SortOrder)) {
      collector.add("order", `order must be one of: ${SORT_ORDERS.join(", ")}`);
    } else {
      query.order = input.order as SortOrder;
    }
  }

  collector.throwIfAny("Invalid note query");
  return query;
}

/** Validate a note identifier at the input boundary. */
export function validateNoteId(input: unknown): string {
  if (typeof input !== "string") {
    throw new ValidationError(
      [{ field: "id", message: "note id must be a string" }],
      "Invalid note id",
    );
  }
  const id = input.trim();
  if (id.length === 0) {
    throw new ValidationError(
      [{ field: "id", message: "note id must not be empty" }],
      "Invalid note id",
    );
  }
  if (id.length > MAX_NOTE_ID_LENGTH) {
    throw new ValidationError(
      [{ field: "id", message: `note id must be at most ${MAX_NOTE_ID_LENGTH} characters` }],
      "Invalid note id",
    );
  }
  return id;
}
