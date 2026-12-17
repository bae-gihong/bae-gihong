import { FileNoteRepository } from "./file.ts";
import { InMemoryNoteRepository } from "./memory.ts";
import type { NoteRepository } from "./repository.ts";
import type { Note } from "../core/types.ts";

export type { NoteRepository } from "./repository.ts";
export { cloneCheckedNotes, cloneNotes, isNoteLike } from "./repository.ts";
export type { NoteCollectionCheckOptions } from "./repository.ts";
export { FileNoteRepository, createTempFilePath, NOTES_FILE_VERSION } from "./file.ts";
export { InMemoryNoteRepository } from "./memory.ts";

export interface CreateNoteRepositoryOptions {
  /** When provided, a `FileNoteRepository` is created (invalid paths throw `StorageError`). */
  filePath?: string;
  /** Seed notes used only for the in-memory default implementation. */
  initialNotes?: readonly Note[];
}

/**
 * Creates the default repository implementation: file backed when a path is
 * supplied, otherwise a transient in-memory store.
 */
export function createNoteRepository(options: CreateNoteRepositoryOptions = {}): NoteRepository {
  if (options.filePath !== undefined) {
    return new FileNoteRepository(options.filePath);
  }
  return new InMemoryNoteRepository(options.initialNotes);
}
