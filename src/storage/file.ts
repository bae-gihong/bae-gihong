import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import { dirname } from "node:path";
import { cloneNote } from "../core/note.ts";
import type { Note } from "../core/types.ts";
import { isFileNotFoundError, StorageError, wrapStorageError } from "../errors/storage_errors.ts";
import { cloneCheckedNotes, isNoteLike } from "./repository.ts";
import type { NoteRepository } from "./repository.ts";

export const NOTES_FILE_VERSION = 1;

interface NotesFilePayload {
  version: number;
  notes: Note[];
}

let tempFileSequence = 0;

/**
 * Builds a collision resistant temporary path next to `filePath`.
 * Keeping the temp file in the same directory guarantees `rename` stays on one volume.
 */
export function createTempFilePath(filePath: string): string {
  tempFileSequence += 1;
  const nonce = Math.random().toString(36).slice(2, 10);
  return `${filePath}.${process.pid}.${tempFileSequence}.${nonce}.tmp`;
}

function parseNote(value: unknown, index: number, filePath: string): Note {
  if (!isNoteLike(value)) {
    throw new StorageError(`Invalid note entry at notes[${index}] in ${filePath}`, {
      reason: "CORRUPT_DATA",
      path: filePath,
      operation: "parse",
    });
  }
  return {
    id: value.id,
    title: value.title,
    content: value.content,
    tags: [...value.tags],
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function parseNotesFile(raw: string, filePath: string): Note[] {
  if (raw.trim().length === 0) {
    throw new StorageError(`Notes file is empty: ${filePath}`, {
      reason: "EMPTY_FILE",
      path: filePath,
      operation: "parse",
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new StorageError(`Failed to parse notes file: ${filePath}`, {
      cause: error,
      reason: "PARSE_FAILED",
      path: filePath,
      operation: "parse",
    });
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    Array.isArray(parsed) ||
    (parsed as { version?: unknown }).version !== NOTES_FILE_VERSION ||
    !Array.isArray((parsed as { notes?: unknown }).notes)
  ) {
    throw new StorageError(
      `Unsupported notes file format: ${filePath} (expected version ${NOTES_FILE_VERSION})`,
      { reason: "UNSUPPORTED_FORMAT", path: filePath, operation: "parse" },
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
