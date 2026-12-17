import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Note } from "../src/core/types.ts";
import { StorageError } from "../src/errors/index.ts";
import { FileNoteRepository, NOTES_FILE_VERSION } from "../src/storage/file.ts";
import { makeNote, withTempDir } from "./helpers.ts";

function isStorageError(pattern?: RegExp): (error: unknown) => boolean {
  return (error: unknown) => {
    assert.ok(error instanceof StorageError, `expected StorageError, got ${String(error)}`);
    if (pattern !== undefined) {
      assert.match(error.message, pattern);
    }
    return true;
  };
}

test("FileNoteRepository rejects an empty file path", () => {
  assert.throws(() => new FileNoteRepository(""), StorageError);
  assert.throws(() => new FileNoteRepository("   "), StorageError);
});

test("FileNoteRepository treats a missing file as an empty store", async () => {
  await withTempDir("file-empty", async (dir) => {
    const filePath = join(dir, "nested", "notes.json");
    const repository = new FileNoteRepository(filePath);
    assert.equal(repository.filePath, filePath);

    assert.deepEqual(await repository.list(), []);
    assert.equal(await repository.findById("missing"), undefined);
    assert.equal(await repository.deleteById("missing"), false);
    await assert.rejects(stat(filePath), { code: "ENOENT" });
  });
});

test("FileNoteRepository persists notes and reloads them in a new instance", async () => {
  await withTempDir("file-persist", async (dir) => {
    const filePath = join(dir, "data", "notes.json");
    const repository = new FileNoteRepository(filePath);
    const note = makeNote({ title: "Persisted" });

    await repository.save(note);

    const raw = await readFile(filePath, "utf8");
    const payload = JSON.parse(raw) as { version: number; notes: Note[] };
    assert.equal(payload.version, NOTES_FILE_VERSION);
    assert.deepEqual(payload.notes, [note]);

    const reloaded = new FileNoteRepository(filePath);
    assert.deepEqual(await reloaded.list(), [note]);
    assert.deepEqual(await reloaded.findById(note.id), note);

    await reloaded.save(makeNote({ title: "Updated" }));
    const secondReload = new FileNoteRepository(filePath);
    assert.equal((await secondReload.findById(note.id))?.title, "Updated");

    assert.equal(await secondReload.deleteById(note.id), true);
    assert.equal(await secondReload.deleteById(note.id), false);
    const thirdReload = new FileNoteRepository(filePath);
    assert.deepEqual(await thirdReload.list(), []);
  });
});

test("FileNoteRepository serializes concurrent saves", async () => {
  await withTempDir("file-concurrent", async (dir) => {
    const filePath = join(dir, "concurrent.json");
    const repository = new FileNoteRepository(filePath);
    const notes = [
      makeNote({ id: "note_a" }),
      makeNote({ id: "note_b" }),
      makeNote({ id: "note_c" }),
    ];

    await Promise.all(notes.map((note) => repository.save(note)));

    const reloaded = new FileNoteRepository(filePath);
    const ids = (await reloaded.list()).map((note) => note.id).sort();
    assert.deepEqual(ids, ["note_a", "note_b", "note_c"]);
  });
});

test("FileNoteRepository returns defensive copies", async () => {
  await withTempDir("file-copies", async (dir) => {
    const filePath = join(dir, "notes.json");
    const repository = new FileNoteRepository(filePath);
    await repository.save(makeNote({ tags: ["dev"] }));

    const fetched = await repository.findById("note_1");
    fetched?.tags.push("mutated");
    assert.deepEqual((await repository.findById("note_1"))?.tags, ["dev"]);

    const listed = await repository.list();
    listed[0]?.tags.push("mutated-list");
    assert.deepEqual((await repository.list())[0]?.tags, ["dev"]);
  });
});

test("FileNoteRepository rejects corrupted JSON without overwriting it", async () => {
  await withTempDir("file-corrupt", async (dir) => {
    const filePath = join(dir, "notes.json");
    await writeFile(filePath, "{ broken", "utf8");
    const repository = new FileNoteRepository(filePath);

    await assert.rejects(() => repository.list(), isStorageError(/Failed to parse/));
    await assert.rejects(() => repository.save(makeNote()), isStorageError(/Failed to parse/));
    assert.equal(await readFile(filePath, "utf8"), "{ broken");
  });
});

test("FileNoteRepository rejects unsupported or invalid file contents", async () => {
  await withTempDir("file-invalid", async (dir) => {
    const invalidPayloads: Array<[string, unknown, RegExp]> = [
      ["version", { version: NOTES_FILE_VERSION + 1, notes: [] }, /Unsupported notes file format/],
      ["notes-shape", { version: NOTES_FILE_VERSION, notes: {} }, /Unsupported notes file format/],
      ["entry", { version: NOTES_FILE_VERSION, notes: [{ id: "note_1" }] }, /Invalid note entry/],
      [
        "duplicate",
        { version: NOTES_FILE_VERSION, notes: [makeNote({ id: "dup" }), makeNote({ id: "dup" })] },
        /Duplicate note id/,
      ],
    ];

    for (const [name, payload, pattern] of invalidPayloads) {
      const filePath = join(dir, `${name}.json`);
      await writeFile(filePath, JSON.stringify(payload), "utf8");
      const repository = new FileNoteRepository(filePath);
      await assert.rejects(() => repository.list(), isStorageError(pattern));
    }
  });
});

test("FileNoteRepository rolls back the cache when saving fails", async () => {
  await withTempDir("file-save-rollback", async (dir) => {
    const blockedParent = join(dir, "blocked");
    const filePath = join(blockedParent, "notes.json");
    const repository = new FileNoteRepository(filePath);
    assert.deepEqual(await repository.list(), []);

    // A regular file where the parent directory is expected makes mkdir fail.
    await writeFile(blockedParent, "blocker", "utf8");
    await assert.rejects(() => repository.save(makeNote()), isStorageError(/Failed to write/));

    assert.equal(await repository.findById("note_1"), undefined);
    assert.deepEqual(await repository.list(), []);
    assert.equal(await readFile(blockedParent, "utf8"), "blocker");
  });
});

test("FileNoteRepository rolls back the cache when deleting fails", async () => {
  await withTempDir("file-delete-rollback", async (dir) => {
    const storeDir = join(dir, "store");
    const filePath = join(storeDir, "notes.json");
    const seed = new FileNoteRepository(filePath);
    await seed.save(makeNote());

    const repository = new FileNoteRepository(filePath);
    assert.deepEqual(await repository.list(), [makeNote()]);

    const movedDir = join(dir, "store-moved");
    await rename(storeDir, movedDir);
    await writeFile(storeDir, "blocker", "utf8");
    await assert.rejects(() => repository.deleteById("note_1"), isStorageError(/Failed to write/));

    assert.deepEqual(await repository.findById("note_1"), makeNote());

    await rm(storeDir, { force: true });
    await rename(movedDir, storeDir);
    const reloaded = new FileNoteRepository(filePath);
    assert.deepEqual(await reloaded.list(), [makeNote()]);
  });
});
