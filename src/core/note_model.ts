import type {
  Note,
  NoteDraft,
  NotePatch,
  NoteSortField,
  SortOrder,
} from "./types.ts";

/** Maximum length of a normalized note title. */
export const MAX_TITLE_LENGTH = 200;
/** Maximum length of a normalized note content. */
export const MAX_CONTENT_LENGTH = 20_000;
/** Maximum number of tags attached to a single note. */
export const MAX_TAGS = 20;
/** Maximum length of a single normalized tag. */
export const MAX_TAG_LENGTH = 32;
/** Maximum length of a note identifier. */
export const MAX_NOTE_ID_LENGTH = 128;

export const DEFAULT_QUERY_LIMIT = 50;
export const MAX_QUERY_LIMIT = 200;
export const DEFAULT_QUERY_SORT: NoteSortField = "createdAt";
export const DEFAULT_QUERY_ORDER: SortOrder = "desc";
/** Sortable note fields shared by queries, validation, CLI parsing and configuration. */
export const NOTE_SORT_FIELDS: readonly NoteSortField[] = ["createdAt", "updatedAt", "title"];
/** Allowed sort directions shared by queries, validation, CLI parsing and configuration. */
export const NOTE_SORT_ORDERS: readonly SortOrder[] = ["asc", "desc"];

/**
 * Allowed note identifiers: start with an alphanumeric character, followed by
 * letters, digits, `.`, `_`, `:` or `-`. Rejects whitespace, slashes and
 * control characters so identifiers are safe in file names and URLs.
 */
export const NOTE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;

/**
 * ISO 8601 timestamp with an explicit UTC designator or numeric offset.
 * Fractional seconds are optional and may carry up to nanosecond precision.
 */
export const ISO_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/;

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/** Value object describing the immutable creation time and last update time of a note. */
export interface NoteTimestamps {
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Create the initial timestamps of a new note: both point at the same instant. */
export function createNoteTimestamps(now: string): NoteTimestamps {
  return { createdAt: now, updatedAt: now };
}

/** Produce the next timestamps of an existing note, keeping `createdAt` untouched. */
export function updateNoteTimestamps(timestamps: NoteTimestamps, now: string): NoteTimestamps {
  return { createdAt: timestamps.createdAt, updatedAt: now };
}

/**
 * Check that a string is a real calendar timestamp in ISO 8601 form.
 * Validates month/day/hour/minute/second ranges, leap years and timezone offsets
 * instead of relying solely on `Date.parse`, which silently rolls invalid dates over.
 */
export function isIsoTimestamp(value: string): boolean {
  const match = ISO_TIMESTAMP_PATTERN.exec(value);
  if (match === null) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const zone = match[8];

  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) {
    return false;
  }

  const maxDay =
    month === 2 && isLeapYear(year) ? 29 : (DAYS_IN_MONTH[month - 1] as number);
  if (day < 1 || day > maxDay) {
    return false;
  }

  if (zone !== "Z") {
    const offsetHours = Number(zone.slice(1, 3));
    const offsetMinutes = Number(zone.slice(4, 6));
    if (offsetHours > 23 || offsetMinutes > 59) {
      return false;
    }
  }

  return true;
}

/** Convert an ISO timestamp to epoch milliseconds. Throws `RangeError` on invalid input. */
export function timestampToMillis(value: string): number {
  const millis = Date.parse(value);
  if (Number.isNaN(millis)) {
    throw new RangeError(`Invalid ISO timestamp: ${value}`);
  }
  return millis;
}

/** Collapse surrounding and repeated whitespace in a note title. */
export function normalizeTitle(title: string): string {
  return title.trim().replace(/\s+/g, " ");
}

/** Normalize line endings and trim surrounding whitespace in note content. */
export function normalizeContent(content: string): string {
  return content.replace(/\r\n?/g, "\n").trim();
}

/** Normalize a single tag: trim, collapse spaces and lowercase it. */
export function normalizeTag(tag: string): string {
  return tag.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Normalize tags, dropping empty values and duplicates while preserving order. */
export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const tag = normalizeTag(raw);
    if (tag.length === 0 || seen.has(tag)) {
      continue;
    }
    seen.add(tag);
    result.push(tag);
  }
  return result;
}

/** Return a defensive copy so callers cannot mutate stored notes. */
export function cloneNote(note: Note): Note {
  return {
    id: note.id,
    title: note.title,
    content: note.content,
    tags: [...note.tags],
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

/** Build a normalized note entity from an already-validated draft. */
export function createNote(draft: NoteDraft, options: { id: string; now: string }): Note {
  return {
    id: options.id,
    title: normalizeTitle(draft.title),
    content: normalizeContent(draft.content ?? ""),
    tags: normalizeTags(draft.tags ?? []),
    ...createNoteTimestamps(options.now),
  };
}

/** Apply an already-validated patch to a note, preserving `id` and `createdAt`. */
export function applyNotePatch(note: Note, patch: NotePatch, now: string): Note {
  const hasChange =
    patch.title !== undefined || patch.content !== undefined || patch.tags !== undefined;
  if (!hasChange) {
    return cloneNote(note);
  }
  return {
    id: note.id,
    title: patch.title !== undefined ? normalizeTitle(patch.title) : note.title,
    content: patch.content !== undefined ? normalizeContent(patch.content) : note.content,
    tags: patch.tags !== undefined ? normalizeTags(patch.tags) : [...note.tags],
    ...updateNoteTimestamps(note, now),
  };
}
