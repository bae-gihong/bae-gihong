import { AppError } from "./app_error.ts";
import type { AppErrorCode } from "./app_error.ts";
import { StorageError } from "./storage_errors.ts";
import { copyValidationIssues } from "./validation_errors.ts";
import type { ValidationIssue } from "./validation_errors.ts";

/** Optional metadata shared by concrete application errors. */
export interface ApplicationErrorOptions {
  cause?: unknown;
}

export class ValidationError extends AppError {
  readonly issues: ValidationIssue[];

  constructor(
    issues: ValidationIssue[],
    message = "Input validation failed",
    options: ApplicationErrorOptions = {},
  ) {
    const copiedIssues = copyValidationIssues(issues);
    super(message, {
      code: "VALIDATION_ERROR",
      details: { issues: copiedIssues },
      cause: options.cause,
    });
    this.name = "ValidationError";
    this.issues = copiedIssues;
  }
}

export class NotFoundError extends AppError {
  readonly resource: string;
  readonly id: string;

  constructor(resource: string, id: string, options: ApplicationErrorOptions = {}) {
    super(`${resource} not found: ${id}`, {
      code: "NOT_FOUND",
      details: { resource, id },
      cause: options.cause,
    });
    this.name = "NotFoundError";
    this.resource = resource;
    this.id = id;
  }
}

export class ConflictError extends AppError {
  readonly resource: string;
  readonly key: string;

  constructor(
    resource: string,
    key: string,
    message?: string,
    options: ApplicationErrorOptions = {},
  ) {
    super(message ?? `${resource} already exists: ${key}`, {
      code: "CONFLICT",
      details: { resource, key },
      cause: options.cause,
    });
    this.name = "ConflictError";
    this.resource = resource;
    this.key = key;
  }
}

export interface ServiceErrorOptions {
  cause?: unknown;
  details?: unknown;
  /** Name of the use case or collaborator call that failed. */
  operation?: string;
}

/**
 * Error raised when an orchestration step fails for an unexpected reason,
 * such as a collaborator throwing a non-application error or violating its contract.
 */
export class ServiceError extends AppError {
  readonly operation: string | undefined;

  constructor(message: string, options: ServiceErrorOptions = {}) {
    const details =
      options.details ??
      (options.operation === undefined ? undefined : { operation: options.operation });
    super(message, { code: "SERVICE_ERROR", cause: options.cause, details });
    this.name = "ServiceError";
    this.operation = options.operation;
  }
}

export function isValidationError(error: unknown): error is ValidationError {
  return error instanceof ValidationError;
}

export function isNotFoundError(error: unknown): error is NotFoundError {
  return error instanceof NotFoundError;
}

export function isConflictError(error: unknown): error is ConflictError {
  return error instanceof ConflictError;
}

export function isServiceError(error: unknown): error is ServiceError {
  return error instanceof ServiceError;
}

export interface ServiceErrorContext {
  /** Name of the use case or collaborator call being executed. */
  operation: string;
  /** Domain resource name used for conflict errors (defaults to `"Note"`). */
  resource?: string;
  /** Identifier involved in the failed operation, used for conflict errors. */
  id?: string;
  /** When true, a `StorageError` with reason `DUPLICATE_ID` becomes a `ConflictError`. */
  mapDuplicateIdToConflict?: boolean;
}

/**
 * Normalizes an error thrown by a collaborator into an application error.
 *
 * - Expected `AppError` subclasses (including `StorageError`) are preserved.
 * - Storage duplicate-id failures become `ConflictError` when the caller opts in.
 * - Anything else is wrapped in `ServiceError`, keeping the original value as `cause`.
 */
export function mapServiceError(error: unknown, context: ServiceErrorContext): AppError {
  const { operation, resource = "Note", id, mapDuplicateIdToConflict = false } = context;
  if (error instanceof StorageError) {
    if (mapDuplicateIdToConflict && error.reason === "DUPLICATE_ID" && id !== undefined) {
      return new ConflictError(resource, id, `${resource} already exists: ${id}`, {
        cause: error,
      });
    }
    return error;
  }
  if (error instanceof AppError) {
    return error;
  }
  return new ServiceError(`Service operation failed: ${operation}`, {
    cause: error,
    operation,
  });
}

export interface SerializedError {
  name: string;
  code: AppErrorCode | "UNKNOWN_ERROR";
  message: string;
  details?: unknown;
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
