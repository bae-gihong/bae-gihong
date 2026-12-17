import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import type { Note } from "../src/core/types.ts";
import { StorageError } from "../src/errors/index.ts";
import {
  cloneCheckedNotes,
  cloneNotes,
  createNoteRepository,
  createTempFilePath,
  FileNoteRepository,
  InMemoryNoteRepository,
  isNoteLike,
} from "../src/storage/index.ts";
import { makeNote, withTempDir } from "./helpers.ts";

test("isNoteLike accepts valid notes and rejects malformed records", () => {
  assert.equal(isNoteLike(makeNote()), true);
  assert.equal(isNoteLike(null), false);
  assert.equal(isNoteLike([]), false);
  assert.equal(isNoteLike({ ...makeNote(), id: "" }), false);
  assert.equal(isNoteLike({ ...makeNote(), title: 1 }), false);
  assert.equal(isNoteLike({ ...makeNote(), tags: ["ok", 2] }), false);
  assert.equal(isNoteLike({ ...makeNote(), createdAt: undefined }), false);
});

test("cloneCheckedNotes returns defensive copies and reports duplicate ids", () => {
  const source = [makeNote({ id: "note_a", tags: ["dev"] }), makeNote({ id: "note_b" })];
  const cloned = cloneCheckedNotes(source);
  assert.deepEqual(cloned, source);
  cloned[0]?.tags.push("mutated");
  assert.deepEqual(source[0]?.tags, ["dev"]);

  assert.throws(
    () => cloneCheckedNotes([makeNote({ id: "dup" }), makeNote({ id: "dup" })]),
    (error: unknown) => {
      assert.ok(error instanceof StorageError);
      assert.equal(error.reason, "DUPLICATE_ID");
      assert.match(error.message, /Duplicate note id "dup"/);
      return true;
    },
  );

  assert.throws(
    () => cloneCheckedNotes([{ id: "broken" } as unknown as Note], { path: "notes.json" }),
    (error: unknown) => {
      assert.ok(error instanceof StorageError);
      assert.equal(error.reason, "INVALID_INPUT");
      assert.match(error.message, /Invalid note entry at notes\[0\] in notes\.json/);
      assert.equal(error.path, "notes.json");
      return true;
    },
  );
});

test("cloneNotes copies each note independently", () => {
  const source = [makeNote({ id: "note_a", tags: ["a"] })];
  const cloned = cloneNotes(source);
  assert.deepEqual(cloned, source);
  cloned[0]!.title = "changed";
  assert.equal(source[0]!.title, "Sample note");
});

test("InMemoryNoteRepository supports replaceAll and rejects invalid notes", async () => {
  const repository = new InMemoryNoteRepository([makeNote({ id: "note_1" })]);
  assert.equal(repository.size, 1);

  await repository.replaceAll([makeNote({ id: "note_2" }), makeNote({ id: "note_3" })]);
  assert.deepEqual((await repository.list()).map((note) => note.id), ["note_2", "note_3"]);

  await assert.rejects(
    () => repository.replaceAll([makeNote({ id: "dup" }), makeNote({ id: "dup" })]),
    (error: unknown) => error instanceof StorageError && error.reason === "INVALID_INPUT",
  );
  await assert.rejects(
    () => repository.save({ id: "" } as unknown as Note),
    (error: unknown) => error instanceof StorageError && error.reason === "INVALID_INPUT",
  );
  assert.deepEqual((await repository.list()).map((note) => note.id), ["note_2", "note_3"]);

  await repository.replaceAll([]);
  assert.equal(repository.size, 0);
  assert.deepEqual(await repository.list(), []);
});

test("createNoteRepository defaults to in-memory and selects file storage by path", async () => {
  const memory = createNoteRepository({ initialNotes: [makeNote({ id: "seed" })] });
  assert.ok(memory instanceof InMemoryNoteRepository);
  assert.deepEqual((await memory.list()).map((note) => note.id), ["seed"]);

  const defaultMemory = createNoteRepository();
  assert.ok(defaultMemory instanceof InMemoryNoteRepository);
  assert.deepEqual(await defaultMemory.list(), []);

  await withTempDir("factory-file", async (dir) => {
    const filePath = join(dir, "notes.json");
    const fileRepository = createNoteRepository({ filePath });
    assert.ok(fileRepository instanceof FileNoteRepository);
    await fileRepository.save(makeNote({ id: "note_1" }));
    assert.deepEqual((await new FileNoteRepository(filePath).list()).map((note) => note.id), [
      "note_1",
    ]);
  });

  assert.throws(() => createNoteRepository({ filePath: "  " }), StorageError);
});

test("createTempFilePath produces unique sibling temp paths", () => {
  const target = join("data", "notes.json");
  const first = createTempFilePath(target);
  const second = createTempFilePath(target);
  assert.notEqual(first, second);
  for (const candidate of [first, second]) {
    assert.ok(candidate.startsWith(`${target}.`));
    assert.ok(candidate.endsWith(".tmp"));
  }
});
