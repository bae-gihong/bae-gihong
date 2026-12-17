import test from "node:test";
import assert from "node:assert/strict";
import {
  ISO_TIMESTAMP_PATTERN,
  MAX_CONTENT_LENGTH,
  MAX_NOTE_ID_LENGTH,
  MAX_TAGS,
  MAX_TAG_LENGTH,
  MAX_TITLE_LENGTH,
  NOTE_ID_PATTERN,
  createNoteTimestamps,
  isIsoTimestamp,
  timestampToMillis,
  updateNoteTimestamps,
} from "../src/core/note_model.ts";

test("note model exposes the documented field limits", () => {
  assert.equal(MAX_TITLE_LENGTH, 200);
  assert.equal(MAX_CONTENT_LENGTH, 20_000);
  assert.equal(MAX_TAGS, 20);
  assert.equal(MAX_TAG_LENGTH, 32);
  assert.equal(MAX_NOTE_ID_LENGTH, 128);
  assert.ok(ISO_TIMESTAMP_PATTERN instanceof RegExp);
  assert.ok(NOTE_ID_PATTERN instanceof RegExp);
});

test("timestamp value object keeps createdAt stable across updates", () => {
  const initial = createNoteTimestamps("2026-12-16T00:00:00.000Z");
  assert.deepEqual(initial, {
    createdAt: "2026-12-16T00:00:00.000Z",
    updatedAt: "2026-12-16T00:00:00.000Z",
  });

  const updated = updateNoteTimestamps(initial, "2026-12-17T08:30:00.000Z");
  assert.deepEqual(updated, {
    createdAt: "2026-12-16T00:00:00.000Z",
    updatedAt: "2026-12-17T08:30:00.000Z",
  });
  assert.deepEqual(initial, {
    createdAt: "2026-12-16T00:00:00.000Z",
    updatedAt: "2026-12-16T00:00:00.000Z",
  });
});

test("isIsoTimestamp accepts UTC, offset and fractional timestamps", () => {
  const valid = [
    "2026-12-16T00:00:00Z",
    "2026-12-16T12:34:56.789Z",
    "2026-12-16T12:34:56+08:00",
    "2026-12-16T12:34:56.123456789-05:30",
    "2024-02-29T23:59:59Z",
    "2000-02-29T00:00:00Z",
  ];
  for (const value of valid) {
    assert.equal(isIsoTimestamp(value), true, `expected ${value} to be valid`);
  }
});

test("isIsoTimestamp rejects malformed, impossible and unzoned timestamps", () => {
  const invalid = [
    "",
    "2026-12-16",
    "2026-12-16T00:00:00",
    "2026-12-16 00:00:00Z",
    "2026-12-16t00:00:00z",
    "2026-13-01T00:00:00Z",
    "2026-00-10T00:00:00Z",
    "2026-02-29T00:00:00Z",
    "1900-02-29T00:00:00Z",
    "2026-04-31T00:00:00Z",
    "2026-12-16T24:00:00Z",
    "2026-12-16T00:60:00Z",
    "2026-12-16T00:00:60Z",
    "2026-12-16T00:00:00+24:00",
    "2026-12-16T00:00:00+08:60",
    "2026-12-16T00:00:00.1234567890Z",
    " 2026-12-16T00:00:00Z",
    "2026-12-16T00:00:00Z ",
  ];
  for (const value of invalid) {
    assert.equal(isIsoTimestamp(value), false, `expected ${JSON.stringify(value)} to be invalid`);
  }
});

test("timestampToMillis resolves offsets and rejects unparseable input", () => {
  assert.equal(
    timestampToMillis("2026-12-16T08:00:00+08:00"),
    timestampToMillis("2026-12-16T00:00:00Z"),
  );
  assert.throws(() => timestampToMillis("not-a-timestamp"), RangeError);
  assert.throws(() => timestampToMillis(""), RangeError);
});

test("NOTE_ID_PATTERN accepts safe identifiers and rejects unsafe characters", () => {
  for (const id of ["note_1", "n1", "note-42", "note:abc.def", "A", "0"]) {
    assert.equal(NOTE_ID_PATTERN.test(id), true, `expected ${id} to match`);
  }
  for (const id of ["", " note_1", "note 1", "_note", "-note", ":note", "note/1", "note\n1", "note\t"]) {
    assert.equal(NOTE_ID_PATTERN.test(id), false, `expected ${JSON.stringify(id)} to be rejected`);
  }
});
