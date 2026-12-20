import {
  DEFAULT_QUERY_LIMIT,
  DEFAULT_QUERY_ORDER,
  DEFAULT_QUERY_SORT,
  cloneNote,
  normalizeTag,
} from "./note_model.ts";
import type { Note, NotePage, NoteQuery, NoteSortField, SortOrder } from "./types.ts";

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
  normalizeContent,
  normalizeTag,
  normalizeTags,
  normalizeTitle,
  timestampToMillis,
  updateNoteTimestamps,
} from "./note_model.ts";
export type { NoteTimestamps } from "./note_model.ts";

export function matchesQuery(note: Note, query: NoteQuery): boolean {
  if (query.tag !== undefined) {
    const tag = normalizeTag(query.tag);
    if (tag.length > 0 && !note.tags.includes(tag)) {
      return false;
    }
  }
  if (query.text !== undefined) {
    const needle = query.text.trim().toLowerCase();
    if (needle.length > 0) {
      const haystacks = [note.title, note.content, ...note.tags];
      if (!haystacks.some((value) => value.toLowerCase().includes(needle))) {
        return false;
      }
    }
  }
  return true;
}

function compareText(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

export function sortNotes(notes: readonly Note[], sort: NoteSortField, order: SortOrder): Note[] {
  const direction = order === "asc" ? 1 : -1;
  return [...notes].sort((a, b) => {
    let comparison: number;
    if (sort === "title") {
      comparison = compareText(a.title.toLowerCase(), b.title.toLowerCase());
    } else {
      comparison = compareText(a[sort], b[sort]);
    }
    if (comparison === 0) {
      comparison = compareText(a.id, b.id);
    }
    return comparison * direction;
  });
}

export function queryNotes(notes: readonly Note[], query: NoteQuery = {}): NotePage {
  const limit = query.limit ?? DEFAULT_QUERY_LIMIT;
  const offset = query.offset ?? 0;
  const sort = query.sort ?? DEFAULT_QUERY_SORT;
  const order = query.order ?? DEFAULT_QUERY_ORDER;

  const filtered = notes.filter((note) => matchesQuery(note, query));
  const sorted = sortNotes(filtered, sort, order);
  const items = sorted.slice(offset, offset + limit).map(cloneNote);

  return { items, total: sorted.length, limit, offset };
}
