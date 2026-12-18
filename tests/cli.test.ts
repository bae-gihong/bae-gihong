import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { withTempDir } from "./helpers.ts";
import { ENV_VARS } from "../src/config/index.ts";

const CLI_PATH = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

interface CliResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

function runCli(args: string[]): CliResult {
  const result = spawnSync(process.execPath, [CLI_PATH, ...args], { encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

test("CLI prints usage with --help", () => {
  const result = runCli(["--help"]);

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage:/);
  assert.match(result.stdout, /create <title>/);
});

test("CLI creates, lists, updates and deletes notes", async () => {
  await withTempDir("cli", async (dir) => {
    const file = join(dir, "notes.json");

    const created = runCli([
      "--file",
      file,
      "create",
      "First note",
      "--content",
      "hello",
      "--tag",
      "Dev",
      "--tag",
      "cli",
    ]);
    assert.equal(created.status, 0, created.stderr);
    const note = JSON.parse(created.stdout) as {
      id: string;
      title: string;
      content: string;
      tags: string[];
    };
    assert.match(note.id, /^note_/);
    assert.equal(note.title, "First note");
    assert.equal(note.content, "hello");
    assert.deepEqual(note.tags, ["dev", "cli"]);

    const listed = runCli(["--file", file, "list", "--tag", "dev"]);
    assert.equal(listed.status, 0, listed.stderr);
    const page = JSON.parse(listed.stdout) as { total: number; items: Array<{ id: string }> };
    assert.equal(page.total, 1);
    assert.equal(page.items[0]?.id, note.id);

    const fetched = runCli(["--file", file, "get", note.id]);
    assert.equal(fetched.status, 0, fetched.stderr);
    assert.equal((JSON.parse(fetched.stdout) as { title: string }).title, "First note");

    const updated = runCli([
      "--file",
      file,
      "update",
      note.id,
      "--title",
      "Updated title",
      "--content",
      "new body",
    ]);
    assert.equal(updated.status, 0, updated.stderr);
    const updatedNote = JSON.parse(updated.stdout) as { title: string; content: string };
    assert.equal(updatedNote.title, "Updated title");
    assert.equal(updatedNote.content, "new body");

    const deleted = runCli(["--file", file, "delete", note.id]);
    assert.equal(deleted.status, 0, deleted.stderr);
    assert.deepEqual(JSON.parse(deleted.stdout), { deleted: note.id });

    const afterDelete = runCli(["--file", file, "list"]);
    assert.equal(afterDelete.status, 0, afterDelete.stderr);
    assert.equal((JSON.parse(afterDelete.stdout) as { total: number }).total, 0);
  });
});

test("CLI reports validation, not-found, storage and usage errors", async () => {
  await withTempDir("cli-errors", async (dir) => {
    const file = join(dir, "notes.json");

    const missingTitle = runCli(["--file", file, "create"]);
    assert.equal(missingTitle.status, 1);
    assert.match(missingTitle.stderr, /title is required/);

    const invalidLimit = runCli(["--file", file, "list", "--limit", "abc"]);
    assert.equal(invalidLimit.status, 1);
    assert.match(invalidLimit.stderr, /--limit must be a number/);

    const limitRange = runCli(["--file", file, "list", "--limit", "0"]);
    assert.equal(limitRange.status, 1);
    assert.match(limitRange.stderr, /limit must be between 1 and 200/);

    const notFound = runCli(["--file", file, "get", "missing"]);
    assert.equal(notFound.status, 1);
    assert.match(notFound.stderr, /NOT_FOUND/);

    const unknownCommand = runCli(["--file", file, "explode"]);
    assert.equal(unknownCommand.status, 1);
    assert.match(unknownCommand.stderr, /unknown command: explode/);

    const unknownOption = runCli(["--file", file, "list", "--nope", "1"]);
    assert.equal(unknownOption.status, 1);
    assert.match(unknownOption.stderr, /unknown option: --nope/);

    const missingValue = runCli(["--file", file, "list", "--tag"]);
    assert.equal(missingValue.status, 1);
    assert.match(missingValue.stderr, /missing value for --tag/);

    await writeFile(file, "{broken", "utf8");
    const corrupted = runCli(["--file", file, "list"]);
    assert.equal(corrupted.status, 1);
    assert.match(corrupted.stderr, /STORAGE_ERROR/);
  });
});
