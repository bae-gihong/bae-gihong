import type {
  Note,
  NoteDraft,
  NotePage,
  NotePatch,
  NoteQuery,
  NoteSortField,
  SortOrder,
} from "./types.ts";

export const DEFAULT_QUERY_LIMIT = 50;
export const MAX_QUERY_LIMIT = 200;
export const DEFAULT_QUERY_SORT: NoteSortField = "createdAt";
export const DEFAULT_QUERY_ORDER: SortOrder = "desc";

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

export function createNote(draft: NoteDraft, options: { id: string; now: string }): Note {
  return {
    id: options.id,
    title: normalizeTitle(draft.title),
    content: normalizeContent(draft.content ?? ""),
    tags: normalizeTags(draft.tags ?? []),
    createdAt: options.now,
    updatedAt: options.now,
  };
}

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
    createdAt: note.createdAt,
    updatedAt: now,
  };
}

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
