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

export {
  ConflictError,
  isConflictError,
  isNotFoundError,
  isServiceError,
  isValidationError,
  mapServiceError,
  NotFoundError,
  serializeError,
  ServiceError,
  ValidationError,
} from "./application_errors.ts";
export type {
  ApplicationErrorOptions,
  SerializedError,
  ServiceErrorContext,
  ServiceErrorOptions,
} from "./application_errors.ts";
