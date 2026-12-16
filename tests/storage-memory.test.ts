import test from "node:test";
import assert from "node:assert/strict";
import { InMemoryNoteRepository } from "../src/storage/memory.ts";
import { makeNote } from "./helpers.ts";

test("InMemoryNoteRepository clones initial notes", async () => {
  const initial = makeNote({ tags: ["dev"] });
  const repository = new InMemoryNoteRepository([initial]);

  initial.tags.push("mutated");
  initial.title = "Mutated";

  const stored = await repository.findById("note_1");
  assert.deepEqual(stored, makeNote({ tags: ["dev"] }));
  assert.equal(repository.size, 1);
});

test("InMemoryNoteRepository supports save, find, list and delete", async () => {
  const repository = new InMemoryNoteRepository();

  assert.deepEqual(await repository.list(), []);
  assert.equal(await repository.findById("missing"), undefined);
  assert.equal(await repository.deleteById("missing"), false);

  await repository.save(makeNote());
  assert.equal(repository.size, 1);
  assert.deepEqual(await repository.findById("note_1"), makeNote());
  assert.deepEqual(await repository.list(), [makeNote()]);

  await repository.save(makeNote({ title: "Updated" }));
  assert.equal((await repository.findById("note_1"))?.title, "Updated");
  assert.equal(repository.size, 1);

  assert.equal(await repository.deleteById("note_1"), true);
  assert.equal(repository.size, 0);
  assert.equal(await repository.findById("note_1"), undefined);
  assert.equal(await repository.deleteById("note_1"), false);
});

test("InMemoryNoteRepository never exposes internal references", async () => {
  const repository = new InMemoryNoteRepository();
  const note = makeNote({ tags: ["dev"] });
  await repository.save(note);

  note.tags.push("after-save");
  assert.deepEqual((await repository.findById("note_1"))?.tags, ["dev"]);

  const fetched = await repository.findById("note_1");
  fetched?.tags.push("mutated-result");
  assert.deepEqual((await repository.findById("note_1"))?.tags, ["dev"]);

  const listed = await repository.list();
  listed[0]?.tags.push("mutated-list");
  assert.deepEqual((await repository.list())[0]?.tags, ["dev"]);
});
