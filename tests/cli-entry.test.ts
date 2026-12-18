import test from "node:test";
import assert from "node:assert/strict";
import { defaultConfig, ENV_VARS } from "../src/config/index.ts";
import type { AppConfig } from "../src/config/index.ts";
import { parseCliArgs, runCli } from "../src/interfaces/cli/index.ts";
import { CliUsageError } from "../src/interfaces/error_handler.ts";
import { NoteService } from "../src/service/note-service.ts";
import { InMemoryNoteRepository } from "../src/storage/memory.ts";

function createCapture() {
  let stdout = "";
  let stderr = "";
  return {
    io: {
      stdout: {
        write(text: string) {
          stdout += text;
          return true;
        },
      },
      stderr: {
        write(text: string) {
          stderr += text;
          return true;
        },
      },
    },
    stdout: () => stdout,
    stderr: () => stderr,
  };
}

function createMemoryService(config: AppConfig): NoteService {
  let counter = 0;
  let tick = 0;
  return new NoteService({
    repository: new InMemoryNoteRepository(),
    idGenerator: {
      next: () => {
        counter += 1;
        return `note_mem_${counter}`;
      },
    },
    clock: {
      now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)).toISOString(),
    },
  });
}

test("parseCliArgs supports --flag=value, repeated --tag and -- terminator", () => {
  const parsed = parseCliArgs([
    "--file=notes.json",
    "create",
    "--content=inline body",
    "--tag=Dev",
    "--tag",
    "cli",
  ]);

  assert.equal(parsed.file, "notes.json");
  assert.equal(parsed.content, "inline body");
  assert.deepEqual(parsed.tags, ["Dev", "cli"]);
  assert.deepEqual(parsed.positionals, ["create"]);

  const escaped = parseCliArgs(["create", "--", "--weird-title"]);
  assert.deepEqual(escaped.positionals, ["create", "--weird-title"]);
  assert.equal(escaped.provided.has("title"), false);
});

test("parseCliArgs parses list query options and keeps sort/order strings", () => {
  const parsed = parseCliArgs([
    "list",
    "--text",
    "hello",
    "--tag",
    "docs",
    "--limit",
    "5",
    "--offset",
    "10",
    "--sort",
    "title",
    "--order",
    "asc",
  ]);

  assert.equal(parsed.text, "hello");
  assert.deepEqual(parsed.tags, ["docs"]);
  assert.equal(parsed.limit, 5);
  assert.equal(parsed.offset, 10);
  assert.equal(parsed.sort, "title");
  assert.equal(parsed.order, "asc");
});

test("parseCliArgs rejects malformed, duplicate, unknown and misplaced options", () => {
  const cases: Array<{ argv: string[]; pattern: RegExp }> = [
    { argv: ["list", "--limit", "abc"], pattern: /--limit must be a number/ },
    { argv: ["list", "--limit", "1.5"], pattern: /--limit must be an integer/ },
    { argv: ["list", "--offset", "  "], pattern: /--offset requires a numeric value/ },
    { argv: ["list", "--sort", "content"], pattern: /--sort must be one of/ },
    { argv: ["list", "--order", "up"], pattern: /--order must be one of/ },
    { argv: ["list", "--limit"], pattern: /missing value for --limit/ },
    { argv: ["list", "--limit", "--offset", "1"], pattern: /missing value for --limit/ },
    { argv: ["list", "--limit", "1", "--limit", "2"], pattern: /duplicate option: --limit/ },
    { argv: ["--file", "a.json", "--file", "b.json", "list"], pattern: /duplicate option: --file/ },
    { argv: ["list", "--nope", "1"], pattern: /unknown option: --nope/ },
    { argv: ["list", "--nope=1"], pattern: /unknown option: --nope/ },
    { argv: ["create", "Title", "--limit", "1"], pattern: /option --limit is not valid for create/ },
    { argv: ["get", "id", "--title", "x"], pattern: /option --title is not valid for get/ },
    { argv: ["delete", "id", "--tag", "x"], pattern: /option --tag is not valid for delete/ },
    { argv: ["list", "--tag", "a", "--tag", "b"], pattern: /list accepts at most one --tag/ },
    { argv: ["explode"], pattern: /unknown command: explode/ },
    { argv: ["   "], pattern: /command must not be empty/ },
    { argv: ["create", "--file", "   ", "Title"], pattern: /--file requires a non-empty path/ },
  ];

  for (const { argv, pattern } of cases) {
    assert.throws(
      () => parseCliArgs(argv),
      (error: unknown) => {
        assert.ok(error instanceof CliUsageError);
        assert.match(error.message, pattern);
        return true;
      },
      `expected argv ${JSON.stringify(argv)} to be rejected`,
    );
  }
});

test("runCli prints help when no command or --help is given", async () => {
  const capture = createCapture();

  const empty = await runCli([], { io: capture.io, env: {} });
  assert.equal(empty, 0);
  assert.match(capture.stdout(), /Usage:/);
  assert.equal(capture.stderr(), "");

  const helpCapture = createCapture();
  const help = await runCli(["--help"], { io: helpCapture.io, env: {} });
  assert.equal(help, 0);
  assert.match(helpCapture.stdout(), /BAE_GIHONG_NOTES_FILE/);
});

test("runCli executes commands against injected service and config", async () => {
  const env = {
    [ENV_VARS.file]: "env-notes.json",
    [ENV_VARS.limit]: "1",
    [ENV_VARS.sort]: "title",
    [ENV_VARS.order]: "asc",
  };
  let sharedService: NoteService | undefined;
  const createService = (): NoteService => (sharedService ??= createMemoryService(defaultConfig()));

  const firstCapture = createCapture();
  assert.equal(
    await runCli(["create", "Alpha", "--tag", "Dev", "--tag", "cli"], {
      io: firstCapture.io,
      env,
      createService,
    }),
    0,
    firstCapture.stderr(),
  );
  const created = JSON.parse(firstCapture.stdout()) as { id: string; tags: string[] };
  assert.match(created.id, /^note_mem_/);
  assert.deepEqual(created.tags, ["dev", "cli"]);

  const secondCapture = createCapture();
  assert.equal(
    await runCli(["create", "Beta", "--content", "second"], {
      io: secondCapture.io,
      env,
      createService,
    }),
    0,
    secondCapture.stderr(),
  );

  const listCapture = createCapture();
  const listCode = await runCli(["list"], {
    io: listCapture.io,
    env,
    createService,
  });
  assert.equal(listCode, 0, listCapture.stderr());
  const page = JSON.parse(listCapture.stdout()) as {
    items: Array<{ title: string }>;
    total: number;
    limit: number;
  };
  assert.equal(page.total, 2);
  assert.equal(page.limit, 1);
  assert.deepEqual(
    page.items.map((item) => item.title),
    ["Alpha"],
  );
});

test("runCli reports config, usage and domain errors with exit code 1", async () => {
  const configCapture = createCapture();
  const configCode = await runCli(["list"], {
    io: configCapture.io,
    env: { [ENV_VARS.limit]: "zero" },
    createService: createMemoryService,
  });
  assert.equal(configCode, 1);
  assert.match(configCapture.stderr(), /\[CONFIG_ERROR\] BAE_GIHONG_NOTES_LIMIT must be an integer/);
  assert.equal(configCapture.stdout(), "");

  const usageCapture = createCapture();
  const usageCode = await runCli(["list", "--sort", "bad"], {
    io: usageCapture.io,
    env: {},
  });
  assert.equal(usageCode, 1);
  assert.match(usageCapture.stderr(), /Error: --sort must be one of/);
  assert.match(usageCapture.stderr(), /Run with --help/);

  const notFoundCapture = createCapture();
  const notFoundCode = await runCli(["get", "missing"], {
    io: notFoundCapture.io,
    env: {},
    createService: createMemoryService,
  });
  assert.equal(notFoundCode, 1);
  assert.match(notFoundCapture.stderr(), /^\[NOT_FOUND\]/);
});
