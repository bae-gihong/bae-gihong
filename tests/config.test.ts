import test from "node:test";
import assert from "node:assert/strict";
import {
  ConfigError,
  DEFAULT_NOTES_FILE,
  ENV_VARS,
  MAX_NOTES_FILE_PATH_LENGTH,
  defaultConfig,
  isConfigError,
  resolveCliConfig,
} from "../src/config/index.ts";
import {
  DEFAULT_QUERY_LIMIT,
  DEFAULT_QUERY_ORDER,
  DEFAULT_QUERY_SORT,
  MAX_QUERY_LIMIT,
} from "../src/core/note.ts";
import { isAppError } from "../src/errors/index.ts";

test("defaultConfig exposes built-in file and query defaults", () => {
  const config = defaultConfig();
  assert.equal(config.file, DEFAULT_NOTES_FILE);
  assert.deepEqual(config.query, {
    limit: DEFAULT_QUERY_LIMIT,
    offset: 0,
    sort: DEFAULT_QUERY_SORT,
    order: DEFAULT_QUERY_ORDER,
  });
});

test("resolveCliConfig falls back to defaults with empty or undefined env", () => {
  const expected = defaultConfig();
  assert.deepEqual(resolveCliConfig(), expected);
  assert.deepEqual(resolveCliConfig({ env: {} }), expected);
  assert.deepEqual(resolveCliConfig({ env: { OTHER: "value" } }), expected);
});

test("resolveCliConfig reads and trims all supported env vars", () => {
  const config = resolveCliConfig({
    env: {
      [ENV_VARS.file]: "  data/custom.json  ",
      [ENV_VARS.limit]: " 5 ",
      [ENV_VARS.offset]: " 12 ",
      [ENV_VARS.sort]: " title ",
      [ENV_VARS.order]: " asc ",
    },
  });

  assert.deepEqual(config, {
    file: "data/custom.json",
    query: { limit: 5, offset: 12, sort: "title", order: "asc" },
  });
});

test("CLI overrides take precedence over environment values", () => {
  const config = resolveCliConfig({
    env: {
      [ENV_VARS.file]: "env.json",
      [ENV_VARS.limit]: "7",
    },
    overrides: { file: "cli.json" },
  });

  assert.equal(config.file, "cli.json");
  assert.equal(config.query.limit, 7);
});

test("resolveCliConfig accepts boundary limit and offset values", () => {
  const minimum = resolveCliConfig({
    env: { [ENV_VARS.limit]: "1", [ENV_VARS.offset]: "0" },
  });
  assert.equal(minimum.query.limit, 1);
  assert.equal(minimum.query.offset, 0);

  const maximum = resolveCliConfig({
    env: { [ENV_VARS.limit]: String(MAX_QUERY_LIMIT) },
  });
  assert.equal(maximum.query.limit, MAX_QUERY_LIMIT);
});

test("resolveCliConfig rejects blank or malformed file paths", () => {
  for (const bad of ["", "   ", "bad\0path", "x".repeat(MAX_NOTES_FILE_PATH_LENGTH + 1)]) {
    assert.throws(
      () => resolveCliConfig({ env: { [ENV_VARS.file]: bad } }),
      (error: unknown) => {
        assert.ok(isConfigError(error));
        assert.ok(isAppError(error));
        assert.equal(error.code, "CONFIG_ERROR");
        assert.equal(error.option, ENV_VARS.file);
        return true;
      },
    );
  }

  assert.throws(
    () => resolveCliConfig({ overrides: { file: "   " } }),
    (error: unknown) => {
      assert.ok(isConfigError(error));
      assert.equal(error.option, "--file");
      assert.match(error.message, /--file must be a non-empty path/);
      return true;
    },
  );
});

test("resolveCliConfig rejects invalid limit env values", () => {
  const badValues = ["", "abc", "1.5", "0", String(MAX_QUERY_LIMIT + 1), "99999999999999999999"];

  for (const bad of badValues) {
    assert.throws(
      () => resolveCliConfig({ env: { [ENV_VARS.limit]: bad } }),
      (error: unknown) => {
        assert.ok(isConfigError(error));
        assert.equal(error.option, ENV_VARS.limit);
        assert.match(error.message, new RegExp(ENV_VARS.limit));
        return true;
      },
      `expected limit value ${JSON.stringify(bad)} to be rejected`,
    );
  }

  assert.throws(
    () => resolveCliConfig({ env: { [ENV_VARS.limit]: "0" } }),
    /must be between 1 and \d+/,
  );
});

test("resolveCliConfig rejects invalid offset env values", () => {
  for (const bad of ["", "abc", "1.5", "-1"]) {
    assert.throws(
      () => resolveCliConfig({ env: { [ENV_VARS.offset]: bad } }),
      (error: unknown) => {
        assert.ok(isConfigError(error));
        assert.equal(error.option, ENV_VARS.offset);
        return true;
      },
      `expected offset value ${JSON.stringify(bad)} to be rejected`,
    );
  }

  assert.throws(
    () => resolveCliConfig({ env: { [ENV_VARS.offset]: "-1" } }),
    /non-negative integer/,
  );
});

test("resolveCliConfig rejects invalid sort and order env values", () => {
  assert.throws(
    () => resolveCliConfig({ env: { [ENV_VARS.sort]: "content" } }),
    (error: unknown) => {
      assert.ok(isConfigError(error));
      assert.equal(error.option, ENV_VARS.sort);
      assert.match(error.message, /createdAt, updatedAt, title/);
      return true;
    },
  );

  assert.throws(
    () => resolveCliConfig({ env: { [ENV_VARS.order]: "up" } }),
    (error: unknown) => {
      assert.ok(isConfigError(error));
      assert.equal(error.option, ENV_VARS.order);
      assert.match(error.message, /asc, desc/);
      return true;
    },
  );
});

test("ConfigError keeps readable metadata and cause", () => {
  const cause = new Error("boom");
  const error = new ConfigError("bad config", { option: "TEST_VAR", cause });

  assert.equal(error.name, "ConfigError");
  assert.equal(error.code, "CONFIG_ERROR");
  assert.equal(error.option, "TEST_VAR");
  assert.equal(error.cause, cause);
  assert.equal(isConfigError(error), true);
  assert.equal(isConfigError(new Error("bad config")), false);
});
