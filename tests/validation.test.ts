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
