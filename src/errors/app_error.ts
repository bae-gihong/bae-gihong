/** Machine-readable codes shared by all expected application failures. */
export type AppErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "CONFLICT"
  | "SERVICE_ERROR"
  | "STORAGE_ERROR"
  | "CONFIG_ERROR";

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

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
