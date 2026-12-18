import test from "node:test";
import assert from "node:assert/strict";
import type { Clock } from "../src/core/types.ts";
import {
  ConflictError,
  NotFoundError,
  ServiceError,
  StorageError,
  ValidationError,
} from "../src/errors/index.ts";
import { NoteService } from "../src/service/note-service.ts";
import type { NoteServiceOptions } from "../src/service/note-service.ts";
import { InMemoryNoteRepository } from "../src/storage/memory.ts";
import type { NoteRepository } from "../src/storage/repository.ts";
import { createMutableClock, createSequentialIds, makeNote } from "./helpers.ts";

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

test("NoteService.updateNote reports identifier and patch issues together", async () => {
  const { service } = createService();

  await assert.rejects(
    () => service.updateNote("  ", { title: "" }),
    (error: unknown) => {
      assert.ok(error instanceof ValidationError);
      assert.equal(error.message, "Invalid note update request");
      const fields = error.issues.map((issue) => issue.field);
      assert.ok(fields.includes("id"));
      assert.ok(fields.includes("title"));
      return true;
    },
  );
});

test("NoteService.updateNote clears content and tags when explicitly provided", async () => {
  const { service, clock } = createService();
  const created = await service.createNote({
    title: "Clear me",
    content: "body",
    tags: ["dev"],
  });

  clock.set("2026-12-16T10:05:00.000Z");
  const cleared = await service.updateNote(created.id, { content: "", tags: [] });

  assert.equal(cleared.content, "");
  assert.deepEqual(cleared.tags, []);
  assert.equal(cleared.updatedAt, "2026-12-16T10:05:00.000Z");
  assert.equal(cleared.createdAt, created.createdAt);
});

test("NoteService rejects invalid clock output and backwards clock updates", async () => {
  const repository = new InMemoryNoteRepository();
  const clock = createMutableClock("not-a-timestamp");
  const service = new NoteService({
    repository,
    clock,
    idGenerator: createSequentialIds(),
  });

  await assert.rejects(
    () => service.createNote({ title: "x" }),
    (error: unknown) =>
      error instanceof ValidationError &&
      error.message === "Invalid clock timestamp" &&
      error.issues[0]?.field === "now",
  );
  assert.equal(repository.size, 0);

  clock.set("2026-12-16T10:00:00.000Z");
  const created = await service.createNote({ title: "x" });

  clock.set("2026-12-16T09:59:59.000Z");
  await assert.rejects(
    () => service.updateNote(created.id, { title: "y" }),
    (error: unknown) =>
      error instanceof ValidationError &&
      error.issues.some((issue) => issue.field === "updatedAt"),
  );
  assert.equal((await service.getNote(created.id)).title, "x");
});

test("NoteService maps id generator and clock failures to ServiceError", async () => {
  const repository = new InMemoryNoteRepository();
  const idFailure = new Error("id source offline");
  const brokenIds = new NoteService({
    repository,
    clock: createMutableClock("2026-12-16T10:00:00.000Z"),
    idGenerator: {
      next: () => {
        throw idFailure;
      },
    },
  });
  await assert.rejects(
    () => brokenIds.createNote({ title: "x" }),
    (error: unknown) =>
      error instanceof ServiceError &&
      error.code === "SERVICE_ERROR" &&
      error.operation === "idGenerator.next" &&
      error.cause === idFailure,
  );

  const clockFailure = new Error("clock offline");
  const brokenClock = new NoteService({
    repository,
    clock: {
      now: () => {
        throw clockFailure;
      },
    },
    idGenerator: createSequentialIds(),
  });
  await assert.rejects(
    () => brokenClock.createNote({ title: "x" }),
    (error: unknown) =>
      error instanceof ServiceError &&
      error.operation === "clock.now" &&
      error.cause === clockFailure,
  );
  assert.equal(repository.size, 0);
});

test("NoteService maps invalid repository contract behaviour to ServiceError", async () => {
  const repository = {
    list: async () => "not-an-array",
    findById: async () => null,
    save: async () => {},
    deleteById: async () => "yes",
  } as unknown as NoteRepository;
  const service = new NoteService({
    repository,
    clock: createMutableClock("2026-12-16T10:00:00.000Z"),
    idGenerator: createSequentialIds(),
  });

  await assert.rejects(
    () => service.getNote("note_1"),
    (error: unknown) =>
      error instanceof ServiceError && error.operation === "repository.findById",
  );
  await assert.rejects(
    () => service.createNote({ title: "x" }),
    (error: unknown) =>
      error instanceof ServiceError && error.operation === "repository.findById",
  );
  await assert.rejects(
    () => service.listNotes(),
    (error: unknown) => error instanceof ServiceError && error.operation === "repository.list",
  );
  await assert.rejects(
    () => service.deleteNote("note_1"),
    (error: unknown) =>
      error instanceof ServiceError && error.operation === "repository.deleteById",
  );

  const invalidListRepository = {
    list: async () => [{ id: "broken" }],
    findById: async () => undefined,
    save: async () => {},
    deleteById: async () => false,
  } as unknown as NoteRepository;
  const invalidListService = new NoteService({ repository: invalidListRepository });
  await assert.rejects(
    () => invalidListService.listNotes(),
    (error: unknown) => error instanceof ServiceError && error.operation === "repository.list",
  );
});

test("NoteService maps write-time storage conflicts and preserves storage errors", async () => {
  const duplicate = new StorageError("duplicate id", {
    reason: "DUPLICATE_ID",
    operation: "write",
  });
  const readFailure = new StorageError("read failed", {
    reason: "READ_FAILED",
    operation: "read",
  });
  const corrupt = new StorageError("duplicate id in file", {
    reason: "DUPLICATE_ID",
    operation: "parse",
  });
  const repository = {
    list: async () => {
      throw readFailure;
    },
    findById: async () => {
      throw corrupt;
    },
    save: async () => {
      throw duplicate;
    },
    deleteById: async () => false,
  } as unknown as NoteRepository;
  const service = new NoteService({
    repository,
    clock: createMutableClock("2026-12-16T10:00:00.000Z"),
    idGenerator: createSequentialIds(),
  });

  await assert.rejects(
    () => service.createNote({ title: "x" }),
    (error: unknown) => error === corrupt,
  );
  await assert.rejects(
    () => service.listNotes(),
    (error: unknown) => error === readFailure,
  );

  const saveOnlyRepository = {
    list: async () => [],
    findById: async () => undefined,
    save: async () => {
      throw duplicate;
    },
    deleteById: async () => false,
  } as unknown as NoteRepository;
  const saveOnlyService = new NoteService({
    repository: saveOnlyRepository,
    clock: createMutableClock("2026-12-16T10:00:00.000Z"),
    idGenerator: createSequentialIds(),
  });

  await assert.rejects(
    () => saveOnlyService.createNote({ title: "x" }),
    (error: unknown) =>
      error instanceof ConflictError &&
      error.resource === "Note" &&
      error.key === "note_1" &&
      error.cause === duplicate,
  );
});

test("NoteService wraps unexpected repository failures as ServiceError with cause", async () => {
  const boom = new Error("disk offline");
  const repository = {
    list: async () => [],
    findById: async () => makeNote(),
    save: async () => {
      throw boom;
    },
    deleteById: async () => true,
  } as unknown as NoteRepository;
  const service = new NoteService({
    repository,
    clock: createMutableClock("2026-12-16T10:00:00.000Z"),
    idGenerator: createSequentialIds(),
  });

  await assert.rejects(
    () => service.updateNote("note_1", { title: "next" }),
    (error: unknown) =>
      error instanceof ServiceError &&
      error.operation === "repository.save" &&
      error.cause === boom,
  );
});

test("NoteService.listNotes handles empty collections and out-of-range pages", async () => {
  const { service, clock } = createService();

  assert.deepEqual(await service.listNotes(), {
    items: [],
    total: 0,
    limit: 50,
    offset: 0,
  });
  assert.deepEqual(await service.listNotes({ tag: "missing" }), {
    items: [],
    total: 0,
    limit: 50,
    offset: 0,
  });

  await service.createNote({ title: "One", tags: ["dev"] });
  clock.set("2026-12-16T10:01:00.000Z");
  await service.createNote({ title: "Two" });

  assert.deepEqual(await service.listNotes({ offset: 5, limit: 10 }), {
    items: [],
    total: 2,
    limit: 10,
    offset: 5,
  });

  const tail = await service.listNotes({ offset: 1, limit: 1 });
  assert.equal(tail.total, 2);
  assert.deepEqual(
    tail.items.map((note) => note.title),
    ["One"],
  );

  await assert.rejects(() => service.listNotes({ offset: -1 }), ValidationError);
  await assert.rejects(() => service.listNotes({ limit: 201 }), ValidationError);
  await assert.rejects(() => service.listNotes({ limit: 1.5 }), ValidationError);
  await assert.rejects(() => service.listNotes({ text: 7 }), ValidationError);
  await assert.rejects(() => service.listNotes({ unknown: true }), ValidationError);
});

test("NoteService frees a conflicting id once the note is deleted", async () => {
  const repository = new InMemoryNoteRepository();
  const service = new NoteService({
    repository,
    clock: createMutableClock("2026-12-16T10:00:00.000Z"),
    idGenerator: { next: () => "fixed_id" },
  });

  await service.createNote({ title: "One" });
  await service.deleteNote("fixed_id");
  const recreated = await service.createNote({ title: "Two" });

  assert.equal(recreated.id, "fixed_id");
  assert.equal(repository.size, 1);
});

test("NoteService reports missing notes consistently after deletion", async () => {
  const { service } = createService();
  const created = await service.createNote({ title: "Soon gone" });
  await service.deleteNote(created.id);

  await assert.rejects(
    () => service.updateNote(created.id, { title: "nope" }),
    (error: unknown) => error instanceof NotFoundError && error.id === created.id,
  );
  await assert.rejects(
    () => service.getNote(created.id),
    (error: unknown) => error instanceof NotFoundError && error.resource === "Note",
  );
  await assert.rejects(() => service.deleteNote(created.id), NotFoundError);
  await assert.rejects(() => service.deleteNote("  "), ValidationError);
  await assert.rejects(() => service.updateNote(created.id, {}), ValidationError);
});

test("NoteService isolates returned list items from repository state", async () => {
  const { service } = createService();
  const created = await service.createNote({ title: "First", tags: ["dev"] });

  const page = await service.listNotes();
  page.items[0]!.tags.push("mutated");
  page.items[0]!.title = "mutated";

  const loaded = await service.getNote(created.id);
  assert.equal(loaded.title, "First");
  assert.deepEqual(loaded.tags, ["dev"]);
});
