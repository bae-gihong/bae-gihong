import test from "node:test";
import assert from "node:assert/strict";
import {
  applyNotePatch,
  cloneNote,
  createNote,
  matchesQuery,
  normalizeContent,
  normalizeTag,
  normalizeTags,
  normalizeTitle,
  queryNotes,
  sortNotes,
} from "../src/core/note.ts";
import { makeNote } from "./helpers.ts";

test("normalization helpers clean up titles, content and tags", () => {
  assert.equal(normalizeTitle("  a \n b  "), "a b");
  assert.equal(normalizeContent("a\r\nb\rc"), "a\nb\nc");
  assert.equal(normalizeTag("  Code   Review "), "code review");
  assert.deepEqual(normalizeTags([" Dev ", "dev", "", "  ", "TypeScript"]), [
    "dev",
    "typescript",
  ]);
});

test("createNote normalizes fields and stamps timestamps", () => {
  const note = createNote(
    { title: "  First   note ", content: " hello\r\nworld ", tags: [" Dev ", "dev"] },
    { id: "note_1", now: "2026-12-16T10:00:00.000Z" },
  );

  assert.deepEqual(note, {
    id: "note_1",
    title: "First note",
    content: "hello\nworld",
    tags: ["dev"],
    createdAt: "2026-12-16T10:00:00.000Z",
    updatedAt: "2026-12-16T10:00:00.000Z",
  });
});

test("createNote applies defaults for omitted content and tags", () => {
  const note = createNote({ title: "Title" }, { id: "note_1", now: "2026-12-16T10:00:00.000Z" });
  assert.equal(note.content, "");
  assert.deepEqual(note.tags, []);
});

test("cloneNote returns a defensive copy", () => {
  const note = makeNote({ tags: ["dev"] });
  const copy = cloneNote(note);

  assert.deepEqual(copy, note);
  assert.notEqual(copy, note);
  assert.notEqual(copy.tags, note.tags);

  copy.tags.push("mutated");
  assert.deepEqual(note.tags, ["dev"]);
});

test("applyNotePatch updates selected fields and preserves createdAt", () => {
  const note = makeNote({
    title: "Old title",
    content: "Old content",
    tags: ["dev"],
    createdAt: "2026-12-16T00:00:00.000Z",
    updatedAt: "2026-12-16T00:00:00.000Z",
  });

  const updated = applyNotePatch(
    note,
    { title: "  New   title ", tags: [" Docs ", "docs"] },
    "2026-12-16T12:00:00.000Z",
  );

  assert.deepEqual(updated, {
    id: note.id,
    title: "New title",
    content: "Old content",
    tags: ["docs"],
    createdAt: "2026-12-16T00:00:00.000Z",
    updatedAt: "2026-12-16T12:00:00.000Z",
  });
  assert.equal(note.title, "Old title");
  assert.deepEqual(note.tags, ["dev"]);
});

test("applyNotePatch with an empty patch returns an unchanged copy", () => {
  const note = makeNote();
  const patched = applyNotePatch(note, {}, "2026-12-16T12:00:00.000Z");

  assert.deepEqual(patched, note);
  assert.notEqual(patched, note);
  assert.notEqual(patched.tags, note.tags);
  assert.equal(patched.updatedAt, note.updatedAt);
});

test("matchesQuery filters by text and tag", () => {
  const note = makeNote({
    title: "Design Notes",
    content: "REST API checklist",
    tags: ["dev", "backend"],
  });

  assert.equal(matchesQuery(note, {}), true);
  assert.equal(matchesQuery(note, { text: "design" }), true);
  assert.equal(matchesQuery(note, { text: "API" }), true);
  assert.equal(matchesQuery(note, { text: "backend" }), true);
  assert.equal(matchesQuery(note, { text: "missing" }), false);
  assert.equal(matchesQuery(note, { tag: " DEV " }), true);
  assert.equal(matchesQuery(note, { tag: "docs" }), false);
  assert.equal(matchesQuery(note, { tag: "dev", text: "api" }), true);
  assert.equal(matchesQuery(note, { tag: "dev", text: "missing" }), false);
});

test("sortNotes sorts by createdAt, updatedAt and title with deterministic ties", () => {
  const notes = [
    makeNote({ id: "n2", title: "beta", createdAt: "2026-12-16T02:00:00.000Z" }),
    makeNote({ id: "n1", title: "Alpha", createdAt: "2026-12-16T01:00:00.000Z" }),
    makeNote({ id: "n3", title: "Gamma", createdAt: "2026-12-16T01:00:00.000Z" }),
  ];

  assert.deepEqual(
    sortNotes(notes, "createdAt", "asc").map((note) => note.id),
    ["n1", "n3", "n2"],
  );
  assert.deepEqual(
    sortNotes(notes, "createdAt", "desc").map((note) => note.id),
    ["n2", "n3", "n1"],
  );
  assert.deepEqual(
    sortNotes(notes, "title", "asc").map((note) => note.id),
    ["n1", "n2", "n3"],
  );
});

test("queryNotes applies defaults, filters, sorting and pagination", () => {
  const notes = [
    makeNote({
      id: "n1",
      title: "Alpha",
      content: "first",
      tags: ["dev"],
      createdAt: "2026-12-16T01:00:00.000Z",
    }),
    makeNote({
      id: "n2",
      title: "beta",
      content: "second alpha",
      tags: ["docs"],
      createdAt: "2026-12-16T02:00:00.000Z",
    }),
    makeNote({
      id: "n3",
      title: "Gamma",
      content: "third",
      tags: ["dev", "docs"],
      createdAt: "2026-12-16T03:00:00.000Z",
    }),
  ];
  const originalOrder = notes.map((note) => note.id);

  const defaults = queryNotes(notes);
  assert.equal(defaults.total, 3);
  assert.equal(defaults.limit, 50);
  assert.equal(defaults.offset, 0);
  assert.deepEqual(defaults.items.map((note) => note.id), ["n3", "n2", "n1"]);

  const byTag = queryNotes(notes, { tag: "dev" });
  assert.deepEqual(byTag.items.map((note) => note.id), ["n3", "n1"]);

  const byText = queryNotes(notes, { text: "ALPHA" });
  assert.deepEqual(byText.items.map((note) => note.id), ["n2", "n1"]);

  const combined = queryNotes(notes, { tag: "docs", text: "alpha" });
  assert.deepEqual(combined.items.map((note) => note.id), ["n2"]);

  const paginated = queryNotes(notes, { limit: 1, offset: 1 });
  assert.equal(paginated.total, 3);
  assert.deepEqual(paginated.items.map((note) => note.id), ["n2"]);

  const sortedByTitle = queryNotes(notes, { sort: "title", order: "asc" });
  assert.deepEqual(sortedByTitle.items.map((note) => note.id), ["n1", "n2", "n3"]);

  const empty = queryNotes(notes, { tag: "unknown" });
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.items, []);

  assert.deepEqual(notes.map((note) => note.id), originalOrder);
});

test("queryNotes returns defensive copies of matched notes", () => {
  const notes = [makeNote({ tags: ["dev"] })];

  const first = queryNotes(notes);
  first.items[0]?.tags.push("mutated");

  const second = queryNotes(notes);
  assert.deepEqual(second.items[0]?.tags, ["dev"]);
  assert.deepEqual(notes[0]?.tags, ["dev"]);
});
