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

  const entries = (parsed as { notes: unknown[] }).notes;
  const notes = entries.map((entry, index) => parseNote(entry, index, filePath));
  const seen = new Set<string>();
  for (const note of notes) {
    if (seen.has(note.id)) {
      throw new StorageError(`Duplicate note id "${note.id}" in ${filePath}`, {
        reason: "DUPLICATE_ID",
        path: filePath,
        operation: "parse",
      });
    }
    seen.add(note.id);
  }
  return notes;
}

/**
 * JSON file backed repository.
 *
 * - File is loaded lazily on first operation; a missing file means an empty store.
 * - Writes are serialized per instance and flushed to a unique temp file that is
 *   fsynced before the atomic rename, so a crash or failure never leaves a
 *   half-written notes file behind.
 * - Corrupted, empty, duplicate-id or unsupported files raise StorageError instead
 *   of being overwritten.
 * - When persisting fails the in-memory cache is rolled back to its previous state.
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
      throw new StorageError("notes file path must be a non-empty string", {
        reason: "INVALID_INPUT",
        operation: "construct",
      });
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
    if (!isNoteLike(note)) {
      throw new StorageError("Cannot save an invalid note record", {
        reason: "INVALID_INPUT",
        path: this.#filePath,
        operation: "validate",
      });
    }
    const snapshot = cloneNote(note);
    await this.#enqueue(async () => {
      await this.#ensureLoaded();
      const previous = this.#cache.get(snapshot.id);
      this.#cache.set(snapshot.id, cloneNote(snapshot));
      try {
        await this.#persist();
      } catch (error) {
        if (previous === undefined) {
          this.#cache.delete(snapshot.id);
        } else {
          this.#cache.set(snapshot.id, previous);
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

  async replaceAll(notes: readonly Note[]): Promise<void> {
    const next = cloneCheckedNotes(notes, {
      path: this.#filePath,
      invalidEntryReason: "INVALID_INPUT",
      duplicateIdReason: "INVALID_INPUT",
    });
    await this.#enqueue(async () => {
      await this.#ensureLoaded();
      const previous = this.#cache;
      this.#cache = new Map(next.map((note) => [note.id, note]));
      try {
        await this.#persist();
      } catch (error) {
        this.#cache = previous;
        throw error;
      }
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
    let raw: string;
    try {
      raw = await readFile(this.#filePath, "utf8");
    } catch (error) {
      if (isFileNotFoundError(error)) {
        this.#cache = new Map();
        return;
      }
      throw wrapStorageError(error, `Failed to read notes file: ${this.#filePath}`, {
        reason: "READ_FAILED",
        path: this.#filePath,
        operation: "read",
      });
    }
    const notes = parseNotesFile(raw, this.#filePath);
    this.#cache = new Map(notes.map((note) => [note.id, note]));
  }

  async #persist(): Promise<void> {
    const payload: NotesFilePayload = {
      version: NOTES_FILE_VERSION,
      notes: [...this.#cache.values()].map(cloneNote),
    };
    const serialized = `${JSON.stringify(payload, null, 2)}\n`;
    const tempPath = createTempFilePath(this.#filePath);
    let handle: FileHandle | undefined;

    try {
      await mkdir(dirname(this.#filePath), { recursive: true });
      handle = await open(tempPath, "w");
      await handle.writeFile(serialized, "utf8");
      await handle.sync();
      await handle.close();
      handle = undefined;
      await rename(tempPath, this.#filePath);
    } catch (error) {
      if (handle !== undefined) {
        await handle.close().catch(() => undefined);
      }
      await rm(tempPath, { force: true }).catch(() => undefined);
      throw wrapStorageError(error, `Failed to write notes file: ${this.#filePath}`, {
        reason: "WRITE_FAILED",
        path: this.#filePath,
        operation: "write",
      });
    }
  }
}
