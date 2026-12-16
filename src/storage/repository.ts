import type { Note } from "../core/types.ts";

/**
 * Persistence boundary for notes.
 * Implementations must return defensive copies so callers cannot mutate stored state.
 */
export interface NoteRepository {
  list(): Promise<Note[]>;
  findById(id: string): Promise<Note | undefined>;
  save(note: Note): Promise<void>;
  deleteById(id: string): Promise<boolean>;
}
