import test from "node:test";
import assert from "node:assert/strict";
import {
  AppError,
  ConflictError,
  NotFoundError,
  ServiceError,
  StorageError,
  ValidationError,
  createStorageErrorDetails,
  createValidationIssue,
  formatValidationIssues,
  isAppError,
  isFileNotFoundError,
  isStorageError,
  serializeError,
  wrapStorageError,
} from "../src/errors/index.ts";

test("ValidationError copies issues and exposes them through details", () => {
  const issues = [{ field: "title", message: "title is required" }];
  const error = new ValidationError(issues);

  assert.ok(error instanceof AppError);
  assert.ok(error instanceof Error);
  assert.equal(error.name, "ValidationError");
  assert.equal(error.code, "VALIDATION_ERROR");
  assert.equal(error.message, "Input validation failed");
  assert.deepEqual(error.issues, issues);
  assert.deepEqual(error.details, { issues });

  issues.push({ field: "extra", message: "mutated" });
  assert.equal(error.issues.length, 1);
});

test("NotFoundError and ConflictError carry resource details", () => {
  const notFound = new NotFoundError("Note", "note_42");
  assert.equal(notFound.code, "NOT_FOUND");
  assert.equal(notFound.name, "NotFoundError");
  assert.equal(notFound.resource, "Note");
  assert.equal(notFound.id, "note_42");
  assert.match(notFound.message, /Note not found: note_42/);
  assert.deepEqual(notFound.details, { resource: "Note", id: "note_42" });

  const conflict = new ConflictError("Note", "note_42");
  assert.equal(conflict.code, "CONFLICT");
  assert.equal(conflict.key, "note_42");
  assert.match(conflict.message, /Note already exists: note_42/);

  const custom = new ConflictError("Note", "note_42", "custom message");
  assert.equal(custom.message, "custom message");
});

test("StorageError keeps the original cause", () => {
  const cause = new SyntaxError("bad json");
  const error = new StorageError("Failed to parse notes file", { cause });

  assert.equal(error.code, "STORAGE_ERROR");
  assert.equal(error.name, "StorageError");
  assert.equal(error.cause, cause);
  assert.equal(error.details, undefined);
  assert.equal(error.reason, undefined);
  assert.equal(error.path, undefined);
  assert.equal(error.operation, undefined);
});

test("StorageError exposes structured reason, path and operation details", () => {
  const cause = new Error("EACCES");
  const error = new StorageError("Failed to write notes file", {
    cause,
    reason: "WRITE_FAILED",
    path: "data/notes.json",
    operation: "write",
  });

  assert.equal(error.reason, "WRITE_FAILED");
  assert.equal(error.path, "data/notes.json");
  assert.equal(error.operation, "write");
  assert.deepEqual(error.details, {
    reason: "WRITE_FAILED",
    path: "data/notes.json",
    operation: "write",
  });
  assert.equal(serializeError(error).details !== undefined, true);

  const explicit = new StorageError("custom", {
    reason: "READ_FAILED",
    details: { extra: true },
  });
  assert.deepEqual(explicit.details, { extra: true });
  assert.deepEqual(createStorageErrorDetails({}), undefined);
  assert.deepEqual(createStorageErrorDetails({ reason: "EMPTY_FILE" }), {
    reason: "EMPTY_FILE",
  });
});

test("storage error guards and wrapping helpers behave predictably", () => {
  const storage = new StorageError("broken", { reason: "CORRUPT_DATA" });
  assert.equal(isStorageError(storage), true);
  assert.equal(isStorageError(new Error("plain")), false);
  assert.equal(isStorageError(null), false);

  assert.equal(isFileNotFoundError(Object.assign(new Error("missing"), { code: "ENOENT" })), true);
  assert.equal(isFileNotFoundError(Object.assign(new Error("denied"), { code: "EACCES" })), false);
  assert.equal(isFileNotFoundError("ENOENT"), false);

  const wrapped = wrapStorageError(new Error("disk"), "Failed to write", {
    reason: "WRITE_FAILED",
    operation: "write",
  });
  assert.ok(wrapped instanceof StorageError);
  assert.equal(wrapped.cause instanceof Error, true);
  assert.equal(wrapped.reason, "WRITE_FAILED");
  assert.equal(wrapped.operation, "write");

  assert.equal(wrapStorageError(storage, "ignored"), storage);
});

test("isAppError distinguishes application errors from other values", () => {
  assert.equal(isAppError(new ValidationError([])), true);
  assert.equal(isAppError(new Error("plain")), false);
  assert.equal(isAppError("oops"), false);
  assert.equal(isAppError(null), false);
});

test("serializeError returns structured data for known and unknown errors", () => {
  const appError = new NotFoundError("Note", "note_1");
  const serializedAppError = serializeError(appError);
  assert.equal(serializedAppError.name, "NotFoundError");
  assert.equal(serializedAppError.code, "NOT_FOUND");
  assert.deepEqual(serializedAppError.details, { resource: "Note", id: "note_1" });

  const validation = serializeError(new ValidationError([{ field: "title", message: "required" }]));
  assert.equal(validation.code, "VALIDATION_ERROR");
  assert.ok("details" in validation);

  const plain = serializeError(new TypeError("boom"));
  assert.deepEqual(plain, { name: "TypeError", code: "UNKNOWN_ERROR", message: "boom" });

  const primitive = serializeError("plain failure");
  assert.deepEqual(primitive, { name: "Error", code: "UNKNOWN_ERROR", message: "plain failure" });
});

test("ValidationError preserves structured issue codes and copies them defensively", () => {
  const issues = [
    { field: "title", message: "title is required", code: "REQUIRED" as const },
    { field: "extra", message: 'unknown field "extra"', code: "UNKNOWN_FIELD" as const },
  ];
  const error = new ValidationError(issues, "Invalid note draft");

  assert.equal(error.message, "Invalid note draft");
  assert.deepEqual(error.issues, issues);
  assert.deepEqual(error.details, { issues });

  issues[0]!.message = "mutated";
  assert.equal(error.issues[0]?.message, "title is required");
});

test("validation issue helpers create, format and copy structured issues", () => {
  const issue = createValidationIssue("limit", "limit must be between 1 and 200", "OUT_OF_RANGE");
  assert.deepEqual(issue, {
    field: "limit",
    message: "limit must be between 1 and 200",
    code: "OUT_OF_RANGE",
  });

  const bare = createValidationIssue("title", "title is required");
  assert.deepEqual(bare, { field: "title", message: "title is required" });
  assert.equal("code" in bare, false);

  assert.equal(
    formatValidationIssues([issue, { field: "title", message: "title is required", code: "REQUIRED" }]),
    "limit: limit must be between 1 and 200; title: title is required",
  );
  assert.equal(formatValidationIssues([]), "");
});
