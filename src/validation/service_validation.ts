import type { NoteDraft, NotePatch, NoteQuery } from "../core/types.ts";
import { ValidationError } from "../errors/index.ts";
import type { ValidationIssue } from "../errors/index.ts";
import {
  validateNoteDraft,
  validateNoteId,
  validateNotePatch,
  validateNoteQuery,
  validateTimestamp,
} from "./note_validator.ts";

/** Normalized identifier and patch returned by `validateUpdateNoteRequest`. */
export interface UpdateNoteRequest {
  readonly id: string;
  readonly patch: NotePatch;
}

function captureIssues<T>(issues: ValidationIssue[], action: () => T): T | undefined {
  try {
    return action();
  } catch (error) {
    if (error instanceof ValidationError) {
      issues.push(...error.issues);
      return undefined;
    }
    throw error;
  }
}

/**
 * Validate an untrusted create request. All validation issues are reported
 * together as a single `ValidationError`, matching `validateNoteDraft`.
 */
export function validateCreateNoteRequest(input: unknown): NoteDraft {
  return validateNoteDraft(input);
}

/** Validate an untrusted identifier for a read use case. */
export function validateGetNoteRequest(id: unknown): string {
  return validateNoteId(id);
}

/** Validate an untrusted identifier for a delete use case. */
export function validateDeleteNoteRequest(id: unknown): string {
  return validateNoteId(id);
}

/**
 * Validate an update request as a whole: identifier and patch issues are
 * collected together so callers receive every problem in one `ValidationError`
 * instead of failing one field at a time.
 */
export function validateUpdateNoteRequest(id: unknown, patch: unknown): UpdateNoteRequest {
  const issues: ValidationIssue[] = [];
  const normalizedId = captureIssues(issues, () => validateNoteId(id));
  const normalizedPatch = captureIssues(issues, () => validateNotePatch(patch));
  if (issues.length > 0) {
    throw new ValidationError(issues, "Invalid note update request");
  }
  return { id: normalizedId as string, patch: normalizedPatch as NotePatch };
}

/** Validate an untrusted list/query request, defaulting to an empty query. */
export function validateListNotesRequest(query: unknown = {}): NoteQuery {
  return validateNoteQuery(query);
}

/**
 * Validate an identifier produced by the injected id generator.
 * Failures keep the same issue shape but use a generator-specific message.
 */
export function validateGeneratedNoteId(input: unknown): string {
  try {
    return validateNoteId(input);
  } catch (error) {
    if (error instanceof ValidationError) {
      throw new ValidationError(error.issues, "Generated note id is invalid");
    }
    throw error;
  }
}

/**
 * Validate the timestamp returned by the injected clock.
 * The issue field is reported as `now` so clock failures are distinguishable
 * from caller-supplied timestamps.
 */
export function validateClockTimestamp(input: unknown): string {
  try {
    return validateTimestamp(input, "now");
  } catch (error) {
    if (error instanceof ValidationError) {
      throw new ValidationError(error.issues, "Invalid clock timestamp");
    }
    throw error;
  }
}
