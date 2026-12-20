import { cloneNote } from "../core/note.ts";
import type { Note } from "../core/types.ts";
import { StorageError } from "../errors/storage_errors.ts";
import type { StorageErrorReason, StorageOperation } from "../errors/storage_errors.ts";

/**
 * Persistence boundary for notes.
 * Implementations must return defensive copies so callers cannot mutate stored state.
 * Every failure caused by the backing store must be reported as a `StorageError`.
 */
export interface NoteRepository {
  list(): Promise<Note[]>;
  findById(id: string): Promise<Note | undefined>;
  save(note: Note): Promise<void>;
  deleteById(id: string): Promise<boolean>;
  /**
   * Replaces the whole collection atomically with respect to other operations
   * on the same repository instance. Optional so lightweight test doubles keep working.
   */
  replaceAll?(notes: readonly Note[]): Promise<void>;
}

export function cloneNotes(notes: readonly Note[]): Note[] {
  return notes.map((note) => cloneNote(note));
}

/** Structural guard for note records coming from untrusted sources (disk, callers). */
export function isNoteLike(value: unknown): value is Note {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    candidate.id.length > 0 &&
    typeof candidate.title === "string" &&
    typeof candidate.content === "string" &&
    Array.isArray(candidate.tags) &&
    candidate.tags.every((tag) => typeof tag === "string") &&
    typeof candidate.createdAt === "string" &&
    typeof candidate.updatedAt === "string"
  );
}

export interface NoteCollectionCheckOptions {
  /** Optional file path included in error details and messages. */
  path?: string;
  /** Storage phase reported on errors (defaults to `"validate"`). */
  operation?: StorageOperation;
  invalidEntryReason?: StorageErrorReason;
  duplicateIdReason?: StorageErrorReason;
}

/**
 * Validates a batch of notes, rejects duplicate ids and returns defensive copies.
 * Throws `StorageError` with a machine-readable reason on the first invalid entry.
 */
export function cloneCheckedNotes(
  notes: readonly Note[],
  options: NoteCollectionCheckOptions = {},
): Note[] {
  const {
    path,
    operation = "validate",
    invalidEntryReason = "INVALID_INPUT",
    duplicateIdReason = "DUPLICATE_ID",
  } = options;
  const locationSuffix = path === undefined ? "" : ` in ${path}`;
  const seen = new Set<string>();
  const result: Note[] = [];

  for (const [index, note] of notes.entries()) {
    if (!isNoteLike(note)) {
      throw new StorageError(`Invalid note entry at notes[${index}]${locationSuffix}`, {
        reason: invalidEntryReason,
        path,
        operation: "validate",
      });
    }
    if (seen.has(note.id)) {
      throw new StorageError(`Duplicate note id "${note.id}"${locationSuffix}`, {
        reason: duplicateIdReason,
        path,
        operation: "validate",
      });
    }
    seen.add(note.id);
    result.push(cloneNote(note));
  }

  return result;
}
