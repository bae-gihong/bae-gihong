import { cloneNote } from "../core/note.ts";
import type { Note } from "../core/types.ts";
import { StorageError } from "../errors/storage_errors.ts";
import { cloneCheckedNotes, isNoteLike } from "./repository.ts";
import type { NoteRepository } from "./repository.ts";

/** In-memory repository, useful for tests and ephemeral sessions. */
export class InMemoryNoteRepository implements NoteRepository {
  #notes = new Map<string, Note>();

  constructor(initialNotes: readonly Note[] = []) {
    for (const note of initialNotes) {
      this.#notes.set(note.id, cloneNote(note));
    }
  }

  get size(): number {
    return this.#notes.size;
  }

  async list(): Promise<Note[]> {
    return [...this.#notes.values()].map(cloneNote);
  }

  async findById(id: string): Promise<Note | undefined> {
    const note = this.#notes.get(id);
    return note === undefined ? undefined : cloneNote(note);
  }

  async save(note: Note): Promise<void> {
    if (!isNoteLike(note)) {
      throw new StorageError("Cannot save an invalid note record", {
        reason: "INVALID_INPUT",
        operation: "validate",
      });
    }
    this.#notes.set(note.id, cloneNote(note));
  }

  async deleteById(id: string): Promise<boolean> {
    return this.#notes.delete(id);
  }

  async replaceAll(notes: readonly Note[]): Promise<void> {
    const next = cloneCheckedNotes(notes, {
      invalidEntryReason: "INVALID_INPUT",
      duplicateIdReason: "INVALID_INPUT",
    });
    this.#notes = new Map(next.map((note) => [note.id, note]));
  }
}
