import { copyValidationIssues } from "./validation_errors.ts";
import type { ValidationIssue } from "./validation_errors.ts";

export {
  createValidationIssue,
  formatValidationIssues,
} from "./validation_errors.ts";
export type {
  ValidationErrorDetails,
  ValidationIssue,
  ValidationIssueCode,
} from "./validation_errors.ts";

export type AppErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "CONFLICT"
  | "STORAGE_ERROR";

export interface ValidationIssue {
  field: string;
  message: string;
}

export interface SerializedError {
  name: string;
  code: AppErrorCode | "UNKNOWN_ERROR";
  message: string;
  details?: unknown;
}

export interface AppErrorOptions {
  code: AppErrorCode;
  details?: unknown;
  cause?: unknown;
}

/**
 * Base class for all expected application failures.
 * Every subclass carries a stable machine-readable `code` and optional `details`.
 */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly details: unknown;

  constructor(message: string, options: AppErrorOptions) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "AppError";
    this.code = options.code;
    this.details = options.details;
  }
}

export class ValidationError extends AppError {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[], message = "Input validation failed") {
    const copiedIssues = issues.map((issue) => ({ field: issue.field, message: issue.message }));
    super(message, { code: "VALIDATION_ERROR", details: { issues: copiedIssues } });
    this.name = "ValidationError";
    this.issues = copiedIssues;
  }
}

export class NotFoundError extends AppError {
  readonly resource: string;
  readonly id: string;

  constructor(resource: string, id: string) {
    super(`${resource} not found: ${id}`, { code: "NOT_FOUND", details: { resource, id } });
    this.name = "NotFoundError";
    this.resource = resource;
    this.id = id;
  }
}

export class ConflictError extends AppError {
  readonly resource: string;
  readonly key: string;

  constructor(resource: string, key: string, message?: string) {
    super(message ?? `${resource} already exists: ${key}`, {
      code: "CONFLICT",
      details: { resource, key },
    });
    this.name = "ConflictError";
    this.resource = resource;
    this.key = key;
  }
}

export class StorageError extends AppError {
  constructor(message: string, options: { cause?: unknown; details?: unknown } = {}) {
    super(message, { code: "STORAGE_ERROR", cause: options.cause, details: options.details });
    this.name = "StorageError";
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function serializeError(error: unknown): SerializedError {
  if (error instanceof AppError) {
    const serialized: SerializedError = {
      name: error.name,
      code: error.code,
      message: error.message,
    };
    if (error.details !== undefined) {
      serialized.details = error.details;
    }
    return serialized;
  }
  if (error instanceof Error) {
    return {
      name: error.name,
      code: "UNKNOWN_ERROR",
      message: error.message,
    };
  }
  return {
    name: "Error",
    code: "UNKNOWN_ERROR",
    message: String(error),
  };
}
