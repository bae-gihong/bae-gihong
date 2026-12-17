import { cloneNote } from "../core/note.ts";
import type { Note } from "../core/types.ts";
import { StorageError } from "../errors/storage_errors.ts";
import type { StorageErrorReason } from "../errors/storage_errors.ts";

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
}
