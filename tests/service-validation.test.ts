import test from "node:test";
import assert from "node:assert/strict";
import { ValidationError } from "../src/errors/index.ts";
import {
  validateClockTimestamp,
  validateCreateNoteRequest,
  validateDeleteNoteRequest,
  validateGeneratedNoteId,
  validateGetNoteRequest,
  validateListNotesRequest,
  validateUpdateNoteRequest,
} from "../src/validation/index.ts";

test("validateCreateNoteRequest normalizes drafts and rejects invalid input", () => {
  assert.deepEqual(
    validateCreateNoteRequest({
      title: "  First   note ",
      content: " hello\r\nworld ",
      tags: [" Dev ", "dev", "Notes"],
    }),
    { title: "First note", content: "hello\nworld", tags: ["dev", "notes"] },
  );

  assert.throws(() => validateCreateNoteRequest({ title: "" }), ValidationError);
  assert.throws(() => validateCreateNoteRequest(null), ValidationError);
  assert.throws(() => validateCreateNoteRequest({ title: "ok", extra: 1 }), ValidationError);
});

test("validateGetNoteRequest and validateDeleteNoteRequest share id rules", () => {
  assert.equal(validateGetNoteRequest("  note_1 "), "note_1");
  assert.equal(validateDeleteNoteRequest("note-2:part.3"), "note-2:part.3");

  const invalidIds: unknown[] = [
    "  ",
    "has space",
    "-leading",
    "slash/id",
    42,
    undefined,
    null,
    "a".repeat(129),
  ];
  for (const invalid of invalidIds) {
    assert.throws(() => validateGetNoteRequest(invalid), ValidationError);
    assert.throws(() => validateDeleteNoteRequest(invalid), ValidationError);
  }
});

test("validateUpdateNoteRequest returns normalized request and merges issues", () => {
  assert.deepEqual(
    validateUpdateNoteRequest("  note_1 ", { title: "  Next ", tags: [" Dev ", "dev"] }),
    { id: "note_1", patch: { title: "Next", tags: ["dev"] } },
  );
  assert.deepEqual(validateUpdateNoteRequest("note_1", { content: "", tags: [] }), {
    id: "note_1",
    patch: { content: "", tags: [] },
  });

  assert.throws(
    () => validateUpdateNoteRequest("  ", { title: "" }),
    (error: unknown) => {
      assert.ok(error instanceof ValidationError);
      assert.equal(error.message, "Invalid note update request");
      assert.deepEqual(
        error.issues.map((issue) => issue.field),
        ["id", "title"],
      );
      return true;
    },
  );

  assert.throws(
    () => validateUpdateNoteRequest("note_1", {}),
    (error: unknown) => error instanceof ValidationError && error.issues[0]?.field === "patch",
  );
  assert.throws(
    () => validateUpdateNoteRequest("note_1", { title: "ok", extra: true }),
    (error: unknown) =>
      error instanceof ValidationError &&
      error.issues.some((issue) => issue.code === "UNKNOWN_FIELD"),
  );
});

test("validateListNotesRequest applies defaults and validates filters", () => {
  assert.deepEqual(validateListNotesRequest(), {
    limit: 50,
    offset: 0,
    sort: "createdAt",
    order: "desc",
  });
  assert.deepEqual(
    validateListNotesRequest({
      text: "  alpha ",
      tag: " Dev ",
      limit: 5,
      offset: 2,
      sort: "title",
      order: "asc",
    }),
    {
      limit: 5,
      offset: 2,
      sort: "title",
      order: "asc",
      text: "alpha",
      tag: "dev",
    },
  );

  assert.throws(() => validateListNotesRequest({ limit: 0 }), ValidationError);
  assert.throws(() => validateListNotesRequest({ offset: -1 }), ValidationError);
  assert.throws(() => validateListNotesRequest({ unknown: true }), ValidationError);
});

test("validateGeneratedNoteId and validateClockTimestamp add boundary context", () => {
  assert.equal(validateGeneratedNoteId("  note_1 "), "note_1");
  assert.throws(
    () => validateGeneratedNoteId("   "),
    (error: unknown) =>
      error instanceof ValidationError &&
      error.message === "Generated note id is invalid" &&
      error.issues[0]?.field === "id" &&
      error.issues[0]?.code === "EMPTY",
  );

  assert.equal(validateClockTimestamp("2026-12-16T10:00:00.000Z"), "2026-12-16T10:00:00.000Z");
  assert.equal(validateClockTimestamp("2026-12-16T18:00:00+08:00"), "2026-12-16T18:00:00+08:00");
  assert.throws(
    () => validateClockTimestamp("2026-02-30T10:00:00Z"),
    (error: unknown) =>
      error instanceof ValidationError &&
      error.message === "Invalid clock timestamp" &&
      error.issues[0]?.field === "now" &&
      error.issues[0]?.code === "INVALID_FORMAT",
  );
  assert.throws(
    () => validateClockTimestamp(undefined),
    (error: unknown) =>
      error instanceof ValidationError &&
      error.issues[0]?.field === "now" &&
      error.issues[0]?.code === "REQUIRED",
  );
});
