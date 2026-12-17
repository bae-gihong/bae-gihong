import { AppError } from "./app_error.ts";
import type { AppErrorCode } from "./app_error.ts";
import { copyValidationIssues } from "./validation_errors.ts";
import type { ValidationIssue } from "./validation_errors.ts";

export { AppError, isAppError } from "./app_error.ts";
export type { AppErrorCode, AppErrorOptions } from "./app_error.ts";

export {
  createStorageErrorDetails,
  isFileNotFoundError,
  isStorageError,
  StorageError,
  wrapStorageError,
} from "./storage_errors.ts";
export type {
  StorageErrorDetails,
  StorageErrorOptions,
  StorageErrorReason,
  StorageOperation,
} from "./storage_errors.ts";

export {
  createValidationIssue,
  formatValidationIssues,
} from "./validation_errors.ts";
export type {
  ValidationErrorDetails,
  ValidationIssue,
  ValidationIssueCode,
} from "./validation_errors.ts";

export interface SerializedError {
  name: string;
  code: AppErrorCode | "UNKNOWN_ERROR";
  message: string;
  details?: unknown;
}

export class ValidationError extends AppError {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[], message = "Input validation failed") {
    const copiedIssues = copyValidationIssues(issues);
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
