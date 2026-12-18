import test from "node:test";
import assert from "node:assert/strict";
import { ConfigError } from "../src/config/index.ts";
import {
  AppError,
  ConflictError,
  NotFoundError,
  ValidationError,
  createValidationIssue,
} from "../src/errors/index.ts";
import {
  CLI_EXIT_CODES,
  CliUsageError,
  ERROR_STATUS_CODES,
  classifyError,
  formatCliError,
  isCliUsageError,
  writeCliError,
} from "../src/interfaces/error_handler.ts";

function capture() {
  let text = "";
  return {
    stream: {
      write(chunk: string) {
        text += chunk;
        return true;
      },
    },
    read: () => text,
  };
}

test("CLI usage errors map to 400 status and include help hint", () => {
  const error = new CliUsageError("unknown option: --nope");
  assert.equal(isCliUsageError(error), true);
  assert.equal(isCliUsageError(new Error("x")), false);

  const formatted = formatCliError(error);
  assert.equal(formatted.category, "usage");
  assert.equal(formatted.code, "CLI_USAGE");
  assert.equal(formatted.statusCode, ERROR_STATUS_CODES.usage);
  assert.equal(formatted.statusCode, 400);
  assert.equal(formatted.exitCode, CLI_EXIT_CODES.FAILURE);
  assert.deepEqual(formatted.lines, [
    "Error: unknown option: --nope",
    "Run with --help for usage.",
  ]);
  assert.match(formatted.stderr, /Run with --help/);
});

test("validation errors render each issue with field and message", () => {
  const error = new ValidationError(
    [
      createValidationIssue("title", "title is required", "REQUIRED"),
      createValidationIssue("tags", "tag must not be empty", "EMPTY"),
    ],
    "Invalid note",
  );

  const formatted = formatCliError(error);
  assert.equal(formatted.category, "validation");
  assert.equal(formatted.code, "VALIDATION_ERROR");
  assert.equal(formatted.statusCode, 400);
  assert.equal(formatted.exitCode, 1);
  assert.deepEqual(formatted.lines, [
    "Invalid note",
    "  - title: title is required",
    "  - tags: tag must not be empty",
  ]);
  assert.equal(formatted.stderr, `${formatted.lines.join("\n")}\n`);
});

test("config errors render the CONFIG_ERROR prefix with readable message", () => {
  const error = new ConfigError("BAE_GIHONG_NOTES_LIMIT must be an integer", {
    option: "BAE_GIHONG_NOTES_LIMIT",
  });

  const formatted = formatCliError(error);
  assert.equal(formatted.category, "config");
  assert.equal(formatted.code, "CONFIG_ERROR");
  assert.equal(formatted.statusCode, 400);
  assert.equal(formatted.exitCode, 1);
  assert.deepEqual(formatted.lines, [
    "[CONFIG_ERROR] BAE_GIHONG_NOTES_LIMIT must be an integer",
  ]);
});

test("application errors map to stable status codes", () => {
  const cases: Array<{ error: unknown; category: string; statusCode: number; prefix: string }> = [
    {
      error: new NotFoundError("Note", "note_1"),
      category: "not_found",
      statusCode: 404,
      prefix: "[NOT_FOUND]",
    },
    {
      error: new ConflictError("Note", "note_1"),
      category: "conflict",
      statusCode: 409,
      prefix: "[CONFLICT]",
    },
    {
      error: new AppError("service broke", { code: "SERVICE_ERROR" }),
      category: "service",
      statusCode: 500,
      prefix: "[SERVICE_ERROR]",
    },
    {
      error: new AppError("disk broke", { code: "STORAGE_ERROR" }),
      category: "storage",
      statusCode: 500,
      prefix: "[STORAGE_ERROR]",
    },
  ];

  for (const { error, category, statusCode, prefix } of cases) {
    assert.equal(classifyError(error), category);
    const formatted = formatCliError(error);
    assert.equal(formatted.category, category);
    assert.equal(formatted.statusCode, statusCode);
    assert.equal(formatted.exitCode, 1);
    assert.ok(formatted.lines[0]?.startsWith(prefix), formatted.lines[0]);
  }
});

test("unexpected errors fall back to a stack trace with exit code 1", () => {
  const error = new Error("kaboom");
  const formatted = formatCliError(error);

  assert.equal(formatted.category, "unexpected");
  assert.equal(formatted.statusCode, 500);
  assert.equal(formatted.exitCode, 1);
  assert.equal(formatted.code, null);
  assert.match(formatted.lines[0] ?? "", /kaboom/);

  const thrownString = formatCliError("plain failure");
  assert.equal(thrownString.category, "unexpected");
  assert.deepEqual(thrownString.lines, ["plain failure"]);
});

test("classifyError recognizes duck-typed application errors", () => {
  const duck = Object.assign(new Error("missing"), { code: "NOT_FOUND" });
  assert.equal(classifyError(duck), "not_found");

  const validationDuck = Object.assign(new Error("bad"), { code: "VALIDATION_ERROR" });
  assert.equal(classifyError(validationDuck), "validation");
});

test("writeCliError writes formatted stderr and returns exit code", () => {
  const output = capture();
  const exitCode = writeCliError(new CliUsageError("bad args"), output.stream);

  assert.equal(exitCode, CLI_EXIT_CODES.FAILURE);
  assert.equal(exitCode, 1);
  assert.match(output.read(), /^Error: bad args\nRun with --help for usage\.\n$/);
});
