import test from "node:test";
import assert from "node:assert/strict";
import { stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ENV_VARS, resolveCliConfig } from "../src/config/index.ts";
import {
  DEFAULT_QUERY_ORDER,
  DEFAULT_QUERY_SORT,
  NOTE_SORT_FIELDS,
  NOTE_SORT_ORDERS,
} from "../src/core/note.ts";
import type { Note } from "../src/core/types.ts";
import { StorageError, ValidationError } from "../src/errors/index.ts";
import {
  NOTE_SORT_FIELDS as PUBLIC_NOTE_SORT_FIELDS,
  NOTE_SORT_ORDERS as PUBLIC_NOTE_SORT_ORDERS,
  validateNoteDraft,
  validateNoteQuery,
  validateNoteRecord,
} from "../src/index.ts";
import { HELP_TEXT, parseCliArgs } from "../src/interfaces/cli/args.ts";
import { formatCliError } from "../src/interfaces/error_handler.ts";
import { FileNoteRepository, NOTES_FILE_VERSION } from "../src/storage/file.ts";
import { cloneCheckedNotes } from "../src/storage/repository.ts";
import { makeNote, withTempDir } from "./helpers.ts";

test("shared sort and order constants drive validation, config and CLI parsing", () => {
  assert.ok(NOTE_SORT_FIELDS.includes(DEFAULT_QUERY_SORT));
  assert.ok(NOTE_SORT_ORDERS.includes(DEFAULT_QUERY_ORDER));
  assert.equal(PUBLIC_NOTE_SORT_FIELDS, NOTE_SORT_FIELDS);
  assert.equal(PUBLIC_NOTE_SORT_ORDERS, NOTE_SORT_ORDERS);

  for (const field of NOTE_SORT_FIELDS) {
    for (const order of NOTE_SORT_ORDERS) {
      const query = validateNoteQuery({ sort: field, order });
      assert.equal(query.sort, field);
      assert.equal(query.order, order);

      const parsed = parseCliArgs(["list", "--sort", field, "--order", order]);
      assert.equal(parsed.sort, field);
      assert.equal(parsed.order, order);

      const config = resolveCliConfig({
        env: {
          [ENV_VARS.sort]: ` ${field} `,
          [ENV_VARS.order]: ` ${order} `,
        },
      });
      assert.equal(config.query.sort, field);
      assert.equal(config.query.order, order);
    }
  }

  assert.match(HELP_TEXT, new RegExp(NOTE_SORT_FIELDS.join("\\|")));
  assert.match(HELP_TEXT, new RegExp(NOTE_SORT_ORDERS.join("\\|")));

  assert.throws(
    () => validateNoteQuery({ sort: "content" }),
    (error: unknown) => {
      assert.ok(error instanceof ValidationError);
      assert.equal(error.issues[0]?.code, "INVALID_FORMAT");
      assert.match(error.issues[0]?.message ?? "", /createdAt, updatedAt, title/);
      return true;
    },
  );
  assert.throws(
    () => parseCliArgs(["list", "--order", "sideways"]),
    /--order must be one of: asc, desc/,
  );
});

test("cloneCheckedNotes honors custom operation and reason metadata", () => {
  assert.throws(
    () =>
      cloneCheckedNotes([{ id: "broken" } as unknown as Note], {
        path: "notes.json",
        operation: "parse",
        invalidEntryReason: "CORRUPT_DATA",
        duplicateIdReason: "DUPLICATE_ID",
      }),
    (error: unknown) => {
      assert.ok(error instanceof StorageError);
      assert.equal(error.reason, "CORRUPT_DATA");
      assert.equal(error.operation, "parse");
      assert.equal(error.path, "notes.json");
      return true;
    },
  );

  assert.throws(
    () =>
      cloneCheckedNotes([makeNote({ id: "dup" }), makeNote({ id: "dup" })], {
        operation: "parse",
        invalidEntryReason: "CORRUPT_DATA",
        duplicateIdReason: "DUPLICATE_ID",
      }),
    (error: unknown) => {
      assert.ok(error instanceof StorageError);
      assert.equal(error.reason, "DUPLICATE_ID");
      assert.equal(error.operation, "parse");
      assert.equal(error.path, undefined);
      return true;
    },
  );

  assert.throws(
    () => cloneCheckedNotes([{ id: "broken" } as unknown as Note]),
    (error: unknown) => error instanceof StorageError && error.operation === "validate",
  );
});

test("FileNoteRepository reports parse-phase metadata for corrupt entries and duplicate ids", async () => {
  await withTempDir("regression-parse", async (dir) => {
    const filePath = join(dir, "notes.json");

    await writeFile(
      filePath,
      JSON.stringify({ version: NOTES_FILE_VERSION, notes: [{ id: "broken" }] }),
    );
    await assert.rejects(
      () => new FileNoteRepository(filePath).list(),
      (error: unknown) => {
        assert.ok(error instanceof StorageError);
        assert.equal(error.reason, "CORRUPT_DATA");
        assert.equal(error.operation, "parse");
        assert.equal(error.path, filePath);
        assert.match(error.message, /Invalid note entry at notes\[0\] in .*notes\.json/);
        return true;
      },
    );

    await writeFile(
      filePath,
      JSON.stringify({
        version: NOTES_FILE_VERSION,
        notes: [makeNote({ id: "dup" }), makeNote({ id: "dup" })],
      }),
    );
    await assert.rejects(
      () => new FileNoteRepository(filePath).list(),
      (error: unknown) => {
        assert.ok(error instanceof StorageError);
        assert.equal(error.reason, "DUPLICATE_ID");
        assert.equal(error.operation, "parse");
        assert.equal(error.path, filePath);
        assert.match(error.message, /Duplicate note id "dup"/);
        return true;
      },
    );
  });
});

test("FileNoteRepository persists successive updates deterministically", async () => {
  await withTempDir("regression-repeat", async (dir) => {
    const filePath = join(dir, "notes.json");
    await new FileNoteRepository(filePath).save(makeNote({ id: "note_1", title: "v1" }));

    for (const version of ["v2", "v3"]) {
      const current = new FileNoteRepository(filePath);
      assert.equal((await current.findById("note_1"))?.title, version === "v2" ? "v1" : "v2");
      await current.save(makeNote({ id: "note_1", title: version }));
      const reloaded = new FileNoteRepository(filePath);
      assert.equal((await reloaded.findById("note_1"))?.title, version);
    }
  });
});

test("withTempDir removes its directory even when the action rejects", async () => {
  let created = "";
  await assert.rejects(
    () =>
      withTempDir("regression-failure", async (dir) => {
        created = dir;
        await writeFile(join(dir, "notes.json"), "{}");
        throw new Error("intentional failure");
      }),
    /intentional failure/,
  );
  assert.notEqual(created, "");
  await assert.rejects(() => stat(created), { code: "ENOENT" });
});

test("formatCliError ignores non-application and prototype-key error codes", () => {
  const prototypeKey = formatCliError(Object.assign(new Error("nope"), { code: "toString" }));
  assert.equal(prototypeKey.category, "unexpected");
  assert.equal(prototypeKey.code, null);
  assert.equal(prototypeKey.statusCode, 500);

  const plainObject = formatCliError({ code: "NOT_FOUND" });
  assert.equal(plainObject.category, "unexpected");
  assert.equal(plainObject.code, null);

  const unknownCode = formatCliError(Object.assign(new Error("disk"), { code: "ENOENT" }));
  assert.equal(unknownCode.category, "unexpected");
  assert.equal(unknownCode.code, null);

  const duckNotFound = formatCliError(Object.assign(new Error("missing"), { code: "NOT_FOUND" }));
  assert.equal(duckNotFound.category, "not_found");
  assert.equal(duckNotFound.code, "NOT_FOUND");
  assert.deepEqual(duckNotFound.lines, ["[NOT_FOUND] missing"]);
});

test("validateNoteDraft and validateNoteRecord share optional-field normalization", () => {
  const draft = validateNoteDraft({ title: "  Hello   World  " });
  assert.deepEqual(draft, { title: "Hello World", content: "", tags: [] });

  const record = validateNoteRecord({
    id: " note_1 ",
    title: " Hello ",
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:01:00.000Z",
  });
  assert.deepEqual(record, {
    id: "note_1",
    title: "Hello",
    content: "",
    tags: [],
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:01:00.000Z",
  });

  assert.throws(
    () => validateNoteDraft({ title: "Ok", content: 5, tags: ["ok", 7] }),
    (error: unknown) => {
      assert.ok(error instanceof ValidationError);
      assert.deepEqual(
        error.issues.map((issue) => `${issue.field}:${issue.code}`),
        ["content:INVALID_TYPE", "tags[1]:INVALID_TYPE"],
      );
      return true;
    },
  );
});
