import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { cloneNote } from "../core/note.ts";
import type { Note } from "../core/types.ts";
import { StorageError } from "../errors/index.ts";
import type { NoteRepository } from "./repository.ts";

export const NOTES_FILE_VERSION = 1;

interface NotesFilePayload {
  version: number;
  notes: Note[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFileNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

function parseNote(value: unknown, index: number, filePath: string): Note {
  const location = `notes[${index}] in ${filePath}`;
  if (!isRecord(value)) {
    throw new StorageError(`Invalid note entry at ${location}`);
  }
  const { id, title, content, tags, createdAt, updatedAt } = value;
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    typeof title !== "string" ||
    typeof content !== "string" ||
    !Array.isArray(tags) ||
    tags.some((tag) => typeof tag !== "string") ||
    typeof createdAt !== "string" ||
    typeof updatedAt !== "string"
  ) {
    throw new StorageError(`Invalid note entry at ${location}`);
  }
  return {
    id,
    title,
    content,
    tags: [...(tags as string[])],
    createdAt,
    updatedAt,
  };
}

function parseNotesFile(raw: string, filePath: string): Note[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new StorageError(`Failed to parse notes file: ${filePath}`, { cause: error });
  }
  if (!isRecord(parsed) || parsed.version !== NOTES_FILE_VERSION || !Array.isArray(parsed.notes)) {
    throw new StorageError(
      `Unsupported notes file format: ${filePath} (expected version ${NOTES_FILE_VERSION})`,
    );
  }
  const notes = parsed.notes.map((entry, index) => parseNote(entry, index, filePath));
  const seen = new Set<string>();
  for (const note of notes) {
    if (seen.has(note.id)) {
      throw new StorageError(`Duplicate note id "${note.id}" in ${filePath}`);
    }
    seen.add(note.id);
  }
  return notes;
}

/**
 * JSON file backed repository.
 *
 * - File is loaded lazily on first operation; a missing file means an empty store.
 * - Writes are atomic (temp file + rename) and serialized per instance.
 * - Corrupted or unsupported files raise StorageError instead of being overwritten.
 * - Assumes a single writing process per file.
 */
export class FileNoteRepository implements NoteRepository {
  readonly #filePath: string;
  #cache = new Map<string, Note>();
  #loaded = false;
  #loadPromise: Promise<void> | undefined;
  #queue: Promise<void> = Promise.resolve();

  constructor(filePath: string) {
    if (typeof filePath !== "string" || filePath.trim().length === 0) {
      throw new StorageError("notes file path must be a non-empty string");
    }
    this.#filePath = filePath;
  }

  get filePath(): string {
    return this.#filePath;
  }

  async list(): Promise<Note[]> {
    await this.#ensureLoaded();
    return [...this.#cache.values()].map(cloneNote);
  }

  async findById(id: string): Promise<Note | undefined> {
    await this.#ensureLoaded();
    const note = this.#cache.get(id);
    return note === undefined ? undefined : cloneNote(note);
  }

  async save(note: Note): Promise<void> {
    await this.#enqueue(async () => {
      await this.#ensureLoaded();
      const previous = this.#cache.get(note.id);
      this.#cache.set(note.id, cloneNote(note));
      try {
        await this.#persist();
      } catch (error) {
        if (previous === undefined) {
          this.#cache.delete(note.id);
        } else {
          this.#cache.set(note.id, previous);
        }
        throw error;
      }
    });
  }

  async deleteById(id: string): Promise<boolean> {
    return this.#enqueue(async () => {
      await this.#ensureLoaded();
      const previous = this.#cache.get(id);
      if (previous === undefined) {
        return false;
      }
      this.#cache.delete(id);
      try {
        await this.#persist();
      } catch (error) {
        this.#cache.set(id, previous);
        throw error;
      }
      return true;
    });
  }

  #enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(task, task);
    this.#queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async #ensureLoaded(): Promise<void> {
    if (this.#loaded) {
      return;
    }
    if (this.#loadPromise === undefined) {
      this.#loadPromise = this.#load()
        .then(() => {
          this.#loaded = true;
        })
        .finally(() => {
          this.#loadPromise = undefined;
        });
    }
    await this.#loadPromise;
  }

  async #load(): Promise<void> {
    try {
      const raw = await readFile(this.#filePath, "utf8");
      const notes = parseNotesFile(raw, this.#filePath);
      this.#cache = new Map(notes.map((note) => [note.id, note]));
    } catch (error) {
      if (isFileNotFound(error)) {
        return;
      }
      if (error instanceof StorageError) {
        throw error;
      }
      throw new StorageError(`Failed to read notes file: ${this.#filePath}`, { cause: error });
    }
  }

  async #persist(): Promise<void> {
    const payload: NotesFilePayload = {
      version: NOTES_FILE_VERSION,
      notes: [...this.#cache.values()].map(cloneNote),
    };
    const serialized = `${JSON.stringify(payload, null, 2)}\n`;
    const tempPath = `${this.#filePath}.${process.pid}.tmp`;
    try {
      await mkdir(dirname(this.#filePath), { recursive: true });
      await writeFile(tempPath, serialized, "utf8");
      await rename(tempPath, this.#filePath);
    } catch (error) {
      await rm(tempPath, { force: true }).catch(() => undefined);
      throw new StorageError(`Failed to write notes file: ${this.#filePath}`, { cause: error });
    }
  }
}
