import { AppError } from "./app_error.ts";

/** Fine grained reason describing why a storage operation failed. */
export type StorageErrorReason =
  | "INVALID_INPUT"
  | "READ_FAILED"
  | "WRITE_FAILED"
  | "PARSE_FAILED"
  | "EMPTY_FILE"
  | "UNSUPPORTED_FORMAT"
  | "CORRUPT_DATA"
  | "DUPLICATE_ID";

/** Logical phase of the storage pipeline that produced an error. */
export type StorageOperation = "construct" | "read" | "parse" | "validate" | "write";

export interface StorageErrorDetails {
  reason?: StorageErrorReason;
  path?: string;
  operation?: StorageOperation;
}

export interface StorageErrorOptions {
  cause?: unknown;
  details?: unknown;
  reason?: StorageErrorReason;
  path?: string;
  operation?: StorageOperation;
}

export function createStorageErrorDetails(
  options: Pick<StorageErrorOptions, "reason" | "path" | "operation">,
): StorageErrorDetails | undefined {
  const details: StorageErrorDetails = {};
  if (options.reason !== undefined) {
    details.reason = options.reason;
  }
  if (options.path !== undefined) {
    details.path = options.path;
  }
  if (options.operation !== undefined) {
    details.operation = options.operation;
  }
  return Object.keys(details).length === 0 ? undefined : details;
}

/**
 * Error raised by repositories for any failure while reading, parsing,
 * validating or writing persisted notes.
 *
 * `reason`, `path` and `operation` are exposed both as typed fields and
 * (unless overridden by explicit `details`) through `details`, so callers can
 * branch on the failure category without parsing messages.
 */
export class StorageError extends AppError {
  readonly reason: StorageErrorReason | undefined;
  readonly path: string | undefined;
  readonly operation: StorageOperation | undefined;

  constructor(message: string, options: StorageErrorOptions = {}) {
    const details =
      options.details ??
      createStorageErrorDetails({
        reason: options.reason,
        path: options.path,
        operation: options.operation,
      });
    super(message, { code: "STORAGE_ERROR", cause: options.cause, details });
    this.name = "StorageError";
    this.reason = options.reason;
    this.path = options.path;
    this.operation = options.operation;
  }
}

export function isStorageError(error: unknown): error is StorageError {
  return error instanceof StorageError;
}

/** Returns true when `error` is a Node.js filesystem `ENOENT` error. */
export function isFileNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

/** Returns true when `error` already is a StorageError; otherwise wraps it as one. */
export function wrapStorageError(
  error: unknown,
  message: string,
  options: Omit<StorageErrorOptions, "cause"> = {},
): StorageError {
  if (error instanceof StorageError) {
    return error;
  }
  return new StorageError(message, { ...options, cause: error });
}
