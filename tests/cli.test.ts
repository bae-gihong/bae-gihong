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

function runCli(args: string[], env: Record<string, string> = {}): CliResult {
  const result = spawnSync(process.execPath, [CLI_PATH, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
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

test("CLI honors env config and lets --file override it", async () => {
  await withTempDir("cli-env", async (dir) => {
    const envFile = join(dir, "env-notes.json");
    const cliFile = join(dir, "cli-notes.json");
    const env = { [ENV_VARS.file]: envFile };

    const createdFromEnv = runCli(["create", "Env note"], env);
    assert.equal(createdFromEnv.status, 0, createdFromEnv.stderr);

    const listed = runCli(["list"], env);
    assert.equal(listed.status, 0, listed.stderr);
    assert.equal((JSON.parse(listed.stdout) as { total: number }).total, 1);

    const override = runCli(["--file", cliFile, "list"], env);
    assert.equal(override.status, 0, override.stderr);
    assert.equal((JSON.parse(override.stdout) as { total: number }).total, 0);

    const inlineValue = runCli([
      `--file=${cliFile}`,
      "create",
      "Inline title",
      "--content=inline body",
      "--tag=docs",
    ]);
    assert.equal(inlineValue.status, 0, inlineValue.stderr);
    const note = JSON.parse(inlineValue.stdout) as { title: string; content: string; tags: string[] };
    assert.equal(note.title, "Inline title");
    assert.equal(note.content, "inline body");
    assert.deepEqual(note.tags, ["docs"]);
  });
});

test("CLI applies env defaults for list query and limits output", async () => {
  await withTempDir("cli-env-query", async (dir) => {
    const file = join(dir, "notes.json");
    const env = { [ENV_VARS.file]: file };

    for (const title of ["Charlie", "Alpha", "Bravo"]) {
      const created = runCli(["create", title], env);
      assert.equal(created.status, 0, created.stderr);
    }

    const listed = runCli(["list"], {
      ...env,
      [ENV_VARS.limit]: "2",
      [ENV_VARS.offset]: "1",
      [ENV_VARS.sort]: "title",
      [ENV_VARS.order]: "asc",
    });
    assert.equal(listed.status, 0, listed.stderr);
    const page = JSON.parse(listed.stdout) as {
      items: Array<{ title: string }>;
      total: number;
      limit: number;
      offset: number;
    };
    assert.equal(page.total, 3);
    assert.equal(page.limit, 2);
    assert.equal(page.offset, 1);
    assert.deepEqual(
      page.items.map((item) => item.title),
      ["Bravo", "Charlie"],
    );

    const cliOverride = runCli(["--file", file, "list", "--limit", "1", "--sort", "title"], {
      ...env,
      [ENV_VARS.limit]: "2",
    });
    assert.equal(cliOverride.status, 0, cliOverride.stderr);
    assert.equal((JSON.parse(cliOverride.stdout) as { limit: number }).limit, 1);
  });
});

test("CLI rejects invalid env configuration with CONFIG_ERROR", async () => {
  await withTempDir("cli-bad-env", async (dir) => {
    const file = join(dir, "notes.json");
    const baseEnv = { [ENV_VARS.file]: file };

    const badLimit = runCli(["list"], { ...baseEnv, [ENV_VARS.limit]: "abc" });
    assert.equal(badLimit.status, 1);
    assert.match(badLimit.stderr, /\[CONFIG_ERROR\] BAE_GIHONG_NOTES_LIMIT must be an integer/);
    assert.equal(badLimit.stdout, "");

    const outOfRange = runCli(["list"], { ...baseEnv, [ENV_VARS.limit]: "0" });
    assert.equal(outOfRange.status, 1);
    assert.match(outOfRange.stderr, /\[CONFIG_ERROR\].*between 1 and \d+/);

    const badSort = runCli(["list"], { ...baseEnv, [ENV_VARS.sort]: "content" });
    assert.equal(badSort.status, 1);
    assert.match(badSort.stderr, /\[CONFIG_ERROR\].*createdAt, updatedAt, title/);

    const badOrder = runCli(["get", "note_x"], { ...baseEnv, [ENV_VARS.order]: "up" });
    assert.equal(badOrder.status, 1);
    assert.match(badOrder.stderr, /\[CONFIG_ERROR\].*asc, desc/);

    const badFile = runCli(["list"], { [ENV_VARS.file]: "   " });
    assert.equal(badFile.status, 1);
    assert.match(badFile.stderr, /\[CONFIG_ERROR\] BAE_GIHONG_NOTES_FILE must be a non-empty path/);
  });
});

test("CLI rejects malformed flags, misplaced options and invalid arguments", async () => {
  await withTempDir("cli-usage", async (dir) => {
    const file = join(dir, "notes.json");
    const base = ["--file", file];

    const duplicate = runCli([...base, "list", "--limit", "1", "--limit", "2"]);
    assert.equal(duplicate.status, 1);
    assert.match(duplicate.stderr, /duplicate option: --limit/);
    assert.match(duplicate.stderr, /Run with --help/);

    const fractional = runCli([...base, "list", "--limit", "1.5"]);
    assert.equal(fractional.status, 1);
    assert.match(fractional.stderr, /--limit must be an integer/);

    const badSort = runCli([...base, "list", "--sort", "content"]);
    assert.equal(badSort.status, 1);
    assert.match(badSort.stderr, /--sort must be one of: createdAt, updatedAt, title/);

    const misplaced = runCli([...base, "get", "note_x", "--title", "nope"]);
    assert.equal(misplaced.status, 1);
    assert.match(misplaced.stderr, /option --title is not valid for get/);

    const multipleListTags = runCli([...base, "list", "--tag", "a", "--tag", "b"]);
    assert.equal(multipleListTags.status, 1);
    assert.match(multipleListTags.stderr, /list accepts at most one --tag/);

    const extraArg = runCli([...base, "get", "a", "b"]);
    assert.equal(extraArg.status, 1);
    assert.match(extraArg.stderr, /unexpected argument for get: b/);

    const escapedTitle = runCli([...base, "create", "--", "--dash-title"]);
    assert.equal(escapedTitle.status, 0, escapedTitle.stderr);
    assert.equal((JSON.parse(escapedTitle.stdout) as { title: string }).title, "--dash-title");
  });
});
