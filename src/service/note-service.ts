import { randomUUID } from "node:crypto";
import { applyNotePatch, cloneNote, createNote, queryNotes } from "../core/note.ts";
import type { Clock, IdGenerator, Note, NotePage } from "../core/types.ts";
import {
  ConflictError,
  NotFoundError,
  ServiceError,
  mapServiceError,
} from "../errors/index.ts";
import { isNoteLike } from "../storage/repository.ts";
import type { NoteRepository } from "../storage/repository.ts";
import {
  validateClockTimestamp,
  validateCreateNoteRequest,
  validateDeleteNoteRequest,
  validateGeneratedNoteId,
  validateGetNoteRequest,
  validateListNotesRequest,
  validateNoteTimestamps,
  validateUpdateNoteRequest,
} from "../validation/index.ts";

export const systemClock: Clock = {
  now: () => new Date().toISOString(),
};

export function createRandomIdGenerator(prefix = "note"): IdGenerator {
  return {
    next: () => `${prefix}_${randomUUID()}`,
  };
}

export interface NoteServiceOptions {
  repository: NoteRepository;
  clock?: Clock;
  idGenerator?: IdGenerator;
}

interface RepositoryCallOptions {
  mapDuplicateIdToConflict?: boolean;
}

/**
 * Application service that orchestrates validation, domain logic and persistence.
 * All inputs are treated as untrusted and validated at this boundary.
 *
 * Errors from collaborators are normalized through `mapServiceError`: expected
 * `AppError` instances propagate unchanged, duplicate-id storage failures on
 * write paths become `ConflictError`, and unexpected failures become
 * `ServiceError` with the original value preserved as `cause`.
 */
export class NoteService {
  #repository: NoteRepository;
  #clock: Clock;
  #idGenerator: IdGenerator;

  constructor(options: NoteServiceOptions) {
    if (!options || typeof options !== "object") {
      throw new TypeError("NoteService requires an options object");
    }
    const { repository, clock, idGenerator } = options;
    if (
      !repository ||
      typeof repository.list !== "function" ||
      typeof repository.findById !== "function" ||
      typeof repository.save !== "function" ||
      typeof repository.deleteById !== "function"
    ) {
      throw new TypeError("NoteService requires a repository implementing NoteRepository");
    }
    if (clock !== undefined && (typeof clock !== "object" || typeof clock.now !== "function")) {
      throw new TypeError("clock must implement Clock");
    }
    if (
      idGenerator !== undefined &&
      (typeof idGenerator !== "object" || typeof idGenerator.next !== "function")
    ) {
      throw new TypeError("idGenerator must implement IdGenerator");
    }
    this.#repository = repository;
    this.#clock = clock ?? systemClock;
    this.#idGenerator = idGenerator ?? createRandomIdGenerator();
  }

  async createNote(input: unknown): Promise<Note> {
    const draft = validateCreateNoteRequest(input);
    const id = this.#generateId();
    const existing = await this.#findNote("repository.findById", id);
    if (existing !== undefined) {
      throw new ConflictError("Note", id);
    }
    const now = this.#readClock();
    const note = createNote(draft, { id, now });
    await this.#callRepository(
      "repository.save",
      id,
      () => this.#repository.save(note),
      { mapDuplicateIdToConflict: true },
    );
    return cloneNote(note);
  }

  async getNote(id: unknown): Promise<Note> {
    const normalizedId = validateGetNoteRequest(id);
    const note = await this.#findNote("repository.findById", normalizedId);
    if (note === undefined) {
      throw new NotFoundError("Note", normalizedId);
    }
    return cloneNote(note);
  }

  async updateNote(id: unknown, patch: unknown): Promise<Note> {
    const request = validateUpdateNoteRequest(id, patch);
    const existing = await this.#findNote("repository.findById", request.id);
    if (existing === undefined) {
      throw new NotFoundError("Note", normalizedId);
    }
    const updated = applyNotePatch(existing, validatedPatch, this.#clock.now());
    await this.#repository.save(updated);
    return cloneNote(updated);
  }

  async deleteNote(id: unknown): Promise<void> {
    const normalizedId = validateNoteId(id);
    const deleted = await this.#repository.deleteById(normalizedId);
    if (!deleted) {
      throw new NotFoundError("Note", normalizedId);
    }
  }

  async listNotes(query: unknown = {}): Promise<NotePage> {
    const validatedQuery = validateNoteQuery(query);
    const notes = await this.#repository.list();
    return queryNotes(notes, validatedQuery);
  }
}
