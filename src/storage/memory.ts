import { cloneNote } from "../core/note.ts";
import type { Note } from "../core/types.ts";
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
    this.#notes.set(note.id, cloneNote(note));
  }

  async deleteById(id: string): Promise<boolean> {
    return this.#notes.delete(id);
  }
}
