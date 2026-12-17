import test from "node:test";
import assert from "node:assert/strict";
import {
  AppError,
  ConflictError,
  NotFoundError,
  StorageError,
  ValidationError,
  createValidationIssue,
  formatValidationIssues,
  isAppError,
  serializeError,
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
