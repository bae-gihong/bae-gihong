import test from "node:test";
import assert from "node:assert/strict";
import type { Clock } from "../src/core/types.ts";
import { ConflictError, NotFoundError, ValidationError } from "../src/errors/index.ts";
import { NoteService } from "../src/service/note-service.ts";
import type { NoteServiceOptions } from "../src/service/note-service.ts";
import { InMemoryNoteRepository } from "../src/storage/memory.ts";
import type { NoteRepository } from "../src/storage/repository.ts";
import { createMutableClock, createSequentialIds } from "./helpers.ts";

function createService(): {
  repository: InMemoryNoteRepository;
  clock: ReturnType<typeof createMutableClock>;
  service: NoteService;
} {
  const repository = new InMemoryNoteRepository();
  const clock = createMutableClock("2026-12-16T10:00:00.000Z");
  const service = new NoteService({
    repository,
    clock,
    idGenerator: createSequentialIds(),
  });
  return { repository, clock, service };
}

test("NoteService.createNote validates, normalizes and stamps the note", async () => {
  const { service } = createService();
  const created = await service.createNote({
    title: "  First   note ",
    content: " hello\r\nworld ",
    tags: [" Dev ", "dev", "Notes"],
  });

  assert.deepEqual(created, {
    id: "note_1",
    title: "First note",
    content: "hello\nworld",
    tags: ["dev", "notes"],
    createdAt: "2026-12-16T10:00:00.000Z",
    updatedAt: "2026-12-16T10:00:00.000Z",
  });
  assert.deepEqual(await service.getNote("  note_1 "), created);
});

test("NoteService.createNote rejects invalid input and invalid generated ids", async () => {
  const { service } = createService();

  await assert.rejects(() => service.createNote({ title: "" }), ValidationError);
  await assert.rejects(() => service.createNote(null), ValidationError);
  await assert.rejects(() => service.createNote({ title: "Valid", extra: 1 }), ValidationError);

  const brokenService = new NoteService({
    repository: new InMemoryNoteRepository(),
    clock: createMutableClock("2026-12-16T10:00:00.000Z"),
    idGenerator: { next: () => "   " },
  });
  await assert.rejects(() => brokenService.createNote({ title: "Valid" }), ValidationError);
});

test("NoteService.updateNote patches fields and advances updatedAt", async () => {
  const { service, clock } = createService();
  const created = await service.createNote({
    title: "First",
    content: "body",
    tags: ["dev"],
  });

  clock.set("2026-12-16T11:30:00.000Z");
  const updated = await service.updateNote(created.id, {
    title: "  Updated  title ",
    tags: [" Docs "],
  });

  assert.equal(updated.title, "Updated title");
  assert.equal(updated.content, "body");
  assert.deepEqual(updated.tags, ["docs"]);
  assert.equal(updated.createdAt, created.createdAt);
  assert.equal(updated.updatedAt, "2026-12-16T11:30:00.000Z");
  assert.deepEqual(await service.getNote(created.id), updated);
});

test("NoteService.updateNote validates ids and patches before writing", async () => {
  const { service } = createService();
  const created = await service.createNote({ title: "First" });

  await assert.rejects(() => service.updateNote(created.id, {}), ValidationError);
  await assert.rejects(
    () => service.updateNote(created.id, { extra: true }),
    ValidationError,
  );
  await assert.rejects(() => service.updateNote("  ", { title: "x" }), ValidationError);
  await assert.rejects(
    () => service.updateNote("missing", { title: "x" }),
    (error: unknown) => error instanceof NotFoundError && error.id === "missing",
  );
  assert.equal((await service.getNote(created.id)).title, "First");
});

test("NoteService.getNote and deleteNote raise NotFoundError for missing notes", async () => {
  const { service } = createService();
  const created = await service.createNote({ title: "To delete" });

  await assert.rejects(
    () => service.getNote("missing"),
    (error: unknown) => error instanceof NotFoundError && error.resource === "Note",
  );
  await assert.rejects(() => service.getNote("   "), ValidationError);
  await assert.rejects(() => service.getNote(42), ValidationError);

  await service.deleteNote(created.id);
  await assert.rejects(() => service.getNote(created.id), NotFoundError);
  await assert.rejects(() => service.deleteNote(created.id), NotFoundError);
  await assert.rejects(() => service.deleteNote(undefined), ValidationError);
});

test("NoteService.listNotes filters, sorts and paginates through the repository", async () => {
  const { service, clock } = createService();
  const first = await service.createNote({ title: "Alpha", content: "first", tags: ["dev"] });
  clock.set("2026-12-16T10:01:00.000Z");
  const second = await service.createNote({
    title: "beta",
    content: "second alpha",
    tags: ["docs"],
  });
  clock.set("2026-12-16T10:02:00.000Z");
  const third = await service.createNote({
    title: "Gamma",
    content: "third",
    tags: ["dev", "docs"],
  });

  const all = await service.listNotes();
  assert.equal(all.total, 3);
  assert.equal(all.limit, 50);
  assert.equal(all.offset, 0);
  assert.deepEqual(all.items.map((note) => note.id), [third.id, second.id, first.id]);

  const byTag = await service.listNotes({ tag: " Dev " });
  assert.deepEqual(byTag.items.map((note) => note.id), [third.id, first.id]);

  const byText = await service.listNotes({ text: "ALPHA" });
  assert.deepEqual(byText.items.map((note) => note.id), [second.id, first.id]);

  const page = await service.listNotes({
    limit: 1,
    offset: 1,
    sort: "title",
    order: "asc",
  });
  assert.equal(page.total, 3);
  assert.equal(page.limit, 1);
  assert.equal(page.offset, 1);
  assert.deepEqual(page.items.map((note) => note.title), ["beta"]);

  await assert.rejects(() => service.listNotes({ limit: 0 }), ValidationError);
  await assert.rejects(() => service.listNotes({ sort: "id" }), ValidationError);
  await assert.rejects(() => service.listNotes(null), ValidationError);
});

test("NoteService raises ConflictError when a generated id already exists", async () => {
  const repository = new InMemoryNoteRepository();
  const service = new NoteService({
    repository,
    clock: createMutableClock("2026-12-16T10:00:00.000Z"),
    idGenerator: { next: () => "fixed_id" },
  });

  const created = await service.createNote({ title: "One" });
  assert.equal(created.id, "fixed_id");
  await assert.rejects(
    () => service.createNote({ title: "Two" }),
    (error: unknown) => error instanceof ConflictError && error.key === "fixed_id",
  );
  assert.equal(repository.size, 1);
});

test("NoteService does not expose internal note references", async () => {
  const { service } = createService();
  const created = await service.createNote({ title: "Copy me", content: "x", tags: ["dev"] });

  created.tags.push("mutated");
  assert.deepEqual((await service.getNote(created.id)).tags, ["dev"]);
});

test("NoteService validates constructor options", () => {
  assert.throws(
    () => new NoteService(undefined as unknown as NoteServiceOptions),
    TypeError,
  );
  assert.throws(
    () => new NoteService({ repository: {} as unknown as NoteRepository }),
    TypeError,
  );
  assert.throws(
    () =>
      new NoteService({
        repository: new InMemoryNoteRepository(),
        clock: {} as unknown as Clock,
      }),
    TypeError,
  );
  assert.throws(
    () =>
      new NoteService({
        repository: new InMemoryNoteRepository(),
        idGenerator: {} as unknown as NoteServiceOptions["idGenerator"],
      }),
    TypeError,
  );
});
