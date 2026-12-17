import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_QUERY_LIMIT } from "../src/core/note.ts";
import { ValidationError } from "../src/errors/index.ts";
import {
  MAX_CONTENT_LENGTH,
  MAX_NOTE_ID_LENGTH,
  MAX_QUERY_TEXT_LENGTH,
  MAX_TAGS,
  MAX_TAG_LENGTH,
  MAX_TITLE_LENGTH,
  validateNoteContent,
  validateNoteDraft,
  validateNoteId,
  validateNotePatch,
  validateNoteQuery,
  validateNoteRecord,
  validateNoteTag,
  validateNoteTags,
  validateNoteTitle,
  validateNoteTimestamps,
  validateTimestamp,
} from "../src/validation/index.ts";

function expectValidationError(action: () => unknown): ValidationError {
  try {
    action();
  } catch (error) {
    assert.ok(error instanceof ValidationError, "expected a ValidationError to be thrown");
    return error;
  }
  assert.fail("expected a ValidationError to be thrown");
}

function expectIssue(error: ValidationError, field: string, pattern?: RegExp): void {
  const matched = error.issues.some(
    (issue) => issue.field === field && (pattern === undefined || pattern.test(issue.message)),
  );
  assert.ok(
    matched,
    `expected an issue on "${field}"${pattern ? ` matching ${pattern}` : ""}, got ${JSON.stringify(error.issues)}`,
  );
}

test("validateNoteDraft normalizes title, content and tags", () => {
  const draft = validateNoteDraft({
    title: "  Hello   world ",
    content: " line1\r\nline2 ",
    tags: [" Dev ", "dev", "Notes"],
  });

  assert.deepEqual(draft, {
    title: "Hello world",
    content: "line1\nline2",
    tags: ["dev", "notes"],
  });
});

test("validateNoteDraft applies defaults for optional fields", () => {
  assert.deepEqual(validateNoteDraft({ title: "Only title" }), {
    title: "Only title",
    content: "",
    tags: [],
  });
});

test("validateNoteDraft rejects non-object inputs", () => {
  for (const input of [null, undefined, "text", 42, [], ["title"]]) {
    const error = expectValidationError(() => validateNoteDraft(input));
    expectIssue(error, "draft");
  }
});

test("validateNoteDraft rejects unknown fields", () => {
  const error = expectValidationError(() =>
    validateNoteDraft({ title: "Valid", extra: true, another: 1 }),
  );
  expectIssue(error, "extra", /unknown field/);
  expectIssue(error, "another", /unknown field/);
});

test("validateNoteDraft validates the title", () => {
  expectIssue(expectValidationError(() => validateNoteDraft({})), "title", /required/);
  expectIssue(expectValidationError(() => validateNoteDraft({ title: 42 })), "title", /string/);
  expectIssue(expectValidationError(() => validateNoteDraft({ title: "   " })), "title", /empty/);
  expectIssue(
    expectValidationError(() => validateNoteDraft({ title: "a".repeat(MAX_TITLE_LENGTH + 1) })),
    "title",
    /at most/,
  );
});

test("validateNoteDraft validates content", () => {
  expectIssue(
    expectValidationError(() => validateNoteDraft({ title: "Valid", content: 5 })),
    "content",
    /string/,
  );
  expectIssue(
    expectValidationError(() =>
      validateNoteDraft({ title: "Valid", content: "a".repeat(MAX_CONTENT_LENGTH + 1) }),
    ),
    "content",
    /at most/,
  );
});

test("validateNoteDraft validates tags and reports element paths", () => {
  expectIssue(
    expectValidationError(() => validateNoteDraft({ title: "Valid", tags: "dev" })),
    "tags",
    /array/,
  );
  expectIssue(
    expectValidationError(() =>
      validateNoteDraft({
        title: "Valid",
        tags: Array.from({ length: MAX_TAGS + 1 }, (_, index) => `tag${index}`),
      }),
    ),
    "tags",
    /at most/,
  );
  expectIssue(
    expectValidationError(() => validateNoteDraft({ title: "Valid", tags: ["ok", 7] })),
    "tags[1]",
    /string/,
  );
  expectIssue(
    expectValidationError(() => validateNoteDraft({ title: "Valid", tags: ["ok", "   "] })),
    "tags[1]",
    /empty/,
  );
  expectIssue(
    expectValidationError(() =>
      validateNoteDraft({ title: "Valid", tags: ["t".repeat(MAX_TAG_LENGTH + 1)] }),
    ),
    "tags[0]",
    /at most/,
  );
});

test("validateNoteDraft collects multiple issues at once", () => {
  const error = expectValidationError(() =>
    validateNoteDraft({ title: " ", content: 5, tags: "dev", extra: 1 }),
  );
  expectIssue(error, "title");
  expectIssue(error, "content");
  expectIssue(error, "tags");
  expectIssue(error, "extra");
});

test("validateNotePatch normalizes provided fields and clears content", () => {
  assert.deepEqual(validateNotePatch({ title: "  New  title ", tags: [" A ", "a"] }), {
    title: "New title",
    tags: ["a"],
  });
  assert.deepEqual(validateNotePatch({ content: "" }), { content: "" });
  assert.deepEqual(validateNotePatch({ content: " line1\r\nline2 " }), { content: "line1\nline2" });
});

test("validateNotePatch rejects empty, non-object and unknown-field patches", () => {
  expectIssue(expectValidationError(() => validateNotePatch(null)), "patch");
  expectIssue(expectValidationError(() => validateNotePatch([])), "patch");
  expectIssue(expectValidationError(() => validateNotePatch({})), "patch", /at least one/);
  expectIssue(expectValidationError(() => validateNotePatch({ extra: 1 })), "extra", /unknown/);
});

test("validateNotePatch validates field values", () => {
  expectIssue(expectValidationError(() => validateNotePatch({ title: "   " })), "title", /empty/);
  expectIssue(expectValidationError(() => validateNotePatch({ title: undefined })), "title");
  expectIssue(expectValidationError(() => validateNotePatch({ content: 12 })), "content", /string/);
  expectIssue(expectValidationError(() => validateNotePatch({ tags: [5] })), "tags[0]", /string/);
});

test("validateNoteQuery returns defaults and normalized filters", () => {
  const defaults = { limit: DEFAULT_QUERY_LIMIT, offset: 0, sort: "createdAt", order: "desc" };
  assert.deepEqual(validateNoteQuery(), defaults);
  assert.deepEqual(validateNoteQuery({}), defaults);

  const query = validateNoteQuery({
    text: "  api ",
    tag: " Dev ",
    limit: 10,
    offset: 5,
    sort: "title",
    order: "asc",
  });
  assert.deepEqual(query, {
    text: "api",
    tag: "dev",
    limit: 10,
    offset: 5,
    sort: "title",
    order: "asc",
  });

  const blankText = validateNoteQuery({ text: "   " });
  assert.equal("text" in blankText, false);
});

test("validateNoteQuery rejects invalid types, ranges and unknown fields", () => {
  const cases: Array<[string, unknown]> = [
    ["limit", 0],
    ["limit", 201],
    ["limit", 1.5],
    ["limit", "10"],
    ["offset", -1],
    ["offset", 2.5],
    ["offset", "1"],
    ["sort", "id"],
    ["order", "up"],
    ["text", 5],
    ["text", "a".repeat(MAX_QUERY_TEXT_LENGTH + 1)],
    ["tag", "   "],
    ["tag", 5],
    ["tag", "t".repeat(MAX_TAG_LENGTH + 1)],
    ["unknown", true],
  ];

  for (const [field, value] of cases) {
    const error = expectValidationError(() => validateNoteQuery({ [field]: value }));
    expectIssue(error, field);
  }

  expectIssue(expectValidationError(() => validateNoteQuery(null)), "query");
  expectIssue(expectValidationError(() => validateNoteQuery([])), "query");
});

test("validateNoteId trims valid identifiers and rejects invalid ones", () => {
  assert.equal(validateNoteId("  note_1 "), "note_1");

  for (const input of [undefined, null, 42, "", "   ", "x".repeat(MAX_NOTE_ID_LENGTH + 1)]) {
    const error = expectValidationError(() => validateNoteId(input));
    expectIssue(error, "id");
  }
});

test("validateNoteDraft issues carry structured codes", () => {
  const error = expectValidationError(() =>
    validateNoteDraft({ title: "  ", content: 5, tags: ["ok", "   "], extra: true }),
  );
  const codes = new Map(error.issues.map((issue) => [issue.field, issue.code]));
  assert.equal(codes.get("title"), "EMPTY");
  assert.equal(codes.get("content"), "INVALID_TYPE");
  assert.equal(codes.get("tags[1]"), "EMPTY");
  assert.equal(codes.get("extra"), "UNKNOWN_FIELD");

  const missing = expectValidationError(() => validateNoteDraft({}));
  assert.deepEqual(missing.issues, [
    { field: "title", message: "title is required", code: "REQUIRED" },
  ]);
});

test("length and count limits report TOO_LONG and TOO_MANY_ITEMS codes", () => {
  const title = expectValidationError(() =>
    validateNoteDraft({ title: "a".repeat(MAX_TITLE_LENGTH + 1) }),
  );
  assert.equal(title.issues[0]?.code, "TOO_LONG");

  const content = expectValidationError(() =>
    validateNoteDraft({ title: "ok", content: "a".repeat(MAX_CONTENT_LENGTH + 1) }),
  );
  assert.equal(content.issues[0]?.code, "TOO_LONG");

  const tags = expectValidationError(() =>
    validateNoteDraft({
      title: "ok",
      tags: Array.from({ length: MAX_TAGS + 1 }, (_, index) => `t${index}`),
    }),
  );
  assert.equal(tags.issues[0]?.code, "TOO_MANY_ITEMS");

  const tag = expectValidationError(() =>
    validateNoteDraft({ title: "ok", tags: ["t".repeat(MAX_TAG_LENGTH + 1)] }),
  );
  assert.equal(tag.issues[0]?.field, "tags[0]");
  assert.equal(tag.issues[0]?.code, "TOO_LONG");
});

test("validateNoteQuery reports range and format codes", () => {
  const limit = expectValidationError(() => validateNoteQuery({ limit: 0 }));
  assert.equal(limit.issues[0]?.code, "OUT_OF_RANGE");

  const limitType = expectValidationError(() => validateNoteQuery({ limit: 1.5 }));
  assert.equal(limitType.issues[0]?.code, "INVALID_TYPE");

  const offset = expectValidationError(() => validateNoteQuery({ offset: -1 }));
  assert.equal(offset.issues[0]?.code, "OUT_OF_RANGE");

  const sort = expectValidationError(() => validateNoteQuery({ sort: "id" }));
  assert.equal(sort.issues[0]?.code, "INVALID_FORMAT");

  const order = expectValidationError(() => validateNoteQuery({ order: "up" }));
  assert.equal(order.issues[0]?.code, "INVALID_FORMAT");
});

test("field validators normalize individual title, content and tag values", () => {
  assert.equal(validateNoteTitle("  Hello   world "), "Hello world");
  assert.equal(validateNoteContent(" a\r\nb "), "a\nb");
  assert.equal(validateNoteTag("  Dev "), "dev");
  assert.deepEqual(validateNoteTags([" Dev ", "dev", "Docs"]), ["dev", "docs"]);
});

test("field validators reject invalid values with structured issues", () => {
  const title = expectValidationError(() => validateNoteTitle("   "));
  assert.deepEqual(title.issues, [
    { field: "title", message: "title must not be empty", code: "EMPTY" },
  ]);
  assert.equal(expectValidationError(() => validateNoteTitle(42)).issues[0]?.code, "INVALID_TYPE");
  assert.equal(
    expectValidationError(() => validateNoteTitle("a".repeat(MAX_TITLE_LENGTH + 1))).issues[0]?.code,
    "TOO_LONG",
  );
  assert.equal(expectValidationError(() => validateNoteContent(7)).issues[0]?.code, "INVALID_TYPE");
  assert.equal(expectValidationError(() => validateNoteTag(" ")).issues[0]?.code, "EMPTY");
  assert.equal(expectValidationError(() => validateNoteTag(5)).issues[0]?.code, "INVALID_TYPE");
  assert.equal(expectValidationError(() => validateNoteTags(undefined)).issues[0]?.code, "REQUIRED");
  assert.equal(expectValidationError(() => validateNoteTags("dev")).issues[0]?.code, "INVALID_TYPE");
});

test("validateNoteId enforces identifier format boundaries", () => {
  assert.equal(validateNoteId(" note-1:a.b_c "), "note-1:a.b_c");

  for (const input of ["note 1", "note/1", "_note", "-note", ":note", "note\n1", "note\t1"]) {
    const error = expectValidationError(() => validateNoteId(input));
    assert.equal(
      error.issues[0]?.code,
      "INVALID_FORMAT",
      `expected INVALID_FORMAT for ${JSON.stringify(input)}`,
    );
  }

  assert.equal(expectValidationError(() => validateNoteId("   ")).issues[0]?.code, "EMPTY");
  assert.equal(expectValidationError(() => validateNoteId(42)).issues[0]?.code, "INVALID_TYPE");
  assert.equal(expectValidationError(() => validateNoteId(undefined)).issues[0]?.code, "REQUIRED");
  assert.equal(
    expectValidationError(() => validateNoteId("x".repeat(MAX_NOTE_ID_LENGTH + 1))).issues[0]?.code,
    "TOO_LONG",
  );
});

test("validateTimestamp validates required, blank and ISO format boundaries", () => {
  assert.equal(validateTimestamp(" 2026-12-16T00:00:00Z "), "2026-12-16T00:00:00Z");
  assert.equal(validateTimestamp("2026-12-16T08:00:00+08:00"), "2026-12-16T08:00:00+08:00");

  const required = expectValidationError(() => validateTimestamp(undefined, "createdAt"));
  assert.deepEqual(required.issues, [
    { field: "createdAt", message: "createdAt is required", code: "REQUIRED" },
  ]);
  assert.equal(expectValidationError(() => validateTimestamp(12345)).issues[0]?.code, "INVALID_TYPE");
  assert.equal(expectValidationError(() => validateTimestamp("   ")).issues[0]?.code, "EMPTY");
  assert.equal(
    expectValidationError(() => validateTimestamp("2026-02-30T00:00:00Z")).issues[0]?.code,
    "INVALID_FORMAT",
  );
  assert.equal(
    expectValidationError(() => validateTimestamp("2026-12-16T00:00:00")).issues[0]?.code,
    "INVALID_FORMAT",
  );
});

test("validateNoteTimestamps requires both values and enforces ordering", () => {
  assert.deepEqual(
    validateNoteTimestamps({
      createdAt: "2026-12-16T00:00:00Z",
      updatedAt: "2026-12-16T01:00:00Z",
    }),
    { createdAt: "2026-12-16T00:00:00Z", updatedAt: "2026-12-16T01:00:00Z" },
  );
  assert.deepEqual(
    validateNoteTimestamps({
      createdAt: "2026-12-16T08:00:00+08:00",
      updatedAt: "2026-12-16T00:00:00Z",
    }),
    { createdAt: "2026-12-16T08:00:00+08:00", updatedAt: "2026-12-16T00:00:00Z" },
  );

  const before = expectValidationError(() =>
    validateNoteTimestamps({
      createdAt: "2026-12-16T02:00:00Z",
      updatedAt: "2026-12-16T01:00:00Z",
    }),
  );
  expectIssue(before, "updatedAt", /earlier/);
  assert.equal(before.issues[0]?.code, "OUT_OF_RANGE");

  const offsetBefore = expectValidationError(() =>
    validateNoteTimestamps({
      createdAt: "2026-12-16T02:00:00Z",
      updatedAt: "2026-12-16T09:00:00+08:00",
    }),
  );
  assert.equal(offsetBefore.issues[0]?.code, "OUT_OF_RANGE");

  const missing = expectValidationError(() =>
    validateNoteTimestamps({ createdAt: "2026-12-16T00:00:00Z" }),
  );
  expectIssue(missing, "updatedAt", /required/);
  assert.equal(missing.issues[0]?.code, "REQUIRED");

  const notObject = expectValidationError(() => validateNoteTimestamps([]));
  assert.equal(notObject.issues[0]?.code, "INVALID_TYPE");

  const unknown = expectValidationError(() =>
    validateNoteTimestamps({
      createdAt: "2026-12-16T00:00:00Z",
      updatedAt: "2026-12-16T00:00:00Z",
      extra: 1,
    }),
  );
  assert.equal(unknown.issues[0]?.field, "extra");
  assert.equal(unknown.issues[0]?.code, "UNKNOWN_FIELD");
});

test("validateNoteRecord normalizes complete persisted records", () => {
  const record = validateNoteRecord({
    id: " note_1 ",
    title: "  First   note ",
    content: " line1\r\nline2 ",
    tags: [" Dev ", "dev"],
    createdAt: "2026-12-16T00:00:00Z",
    updatedAt: "2026-12-16T01:00:00Z",
  });

  assert.deepEqual(record, {
    id: "note_1",
    title: "First note",
    content: "line1\nline2",
    tags: ["dev"],
    createdAt: "2026-12-16T00:00:00Z",
    updatedAt: "2026-12-16T01:00:00Z",
  });
});

test("validateNoteRecord defaults optional fields and reports all field errors", () => {
  const minimal = validateNoteRecord({
    id: "n1",
    title: "Minimal",
    createdAt: "2026-12-16T00:00:00Z",
    updatedAt: "2026-12-16T00:00:00Z",
  });
  assert.equal(minimal.content, "");
  assert.deepEqual(minimal.tags, []);

  const error = expectValidationError(() =>
    validateNoteRecord({
      id: "bad id",
      title: " ",
      content: 9,
      tags: "dev",
      createdAt: "yesterday",
      updatedAt: "2026-12-16T00:00:00Z",
      extra: true,
    }),
  );
  expectIssue(error, "id");
  expectIssue(error, "title");
  expectIssue(error, "content");
  expectIssue(error, "tags");
  expectIssue(error, "createdAt");
  expectIssue(error, "extra");
  assert.equal(error.issues.find((issue) => issue.field === "id")?.code, "INVALID_FORMAT");
  assert.equal(error.issues.find((issue) => issue.field === "createdAt")?.code, "INVALID_FORMAT");

  expectIssue(expectValidationError(() => validateNoteRecord(null)), "note", /object/);
  expectIssue(expectValidationError(() => validateNoteRecord([])), "note", /object/);
});
