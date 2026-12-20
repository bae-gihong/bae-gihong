import {
  DEFAULT_QUERY_LIMIT,
  DEFAULT_QUERY_ORDER,
  DEFAULT_QUERY_SORT,
  MAX_QUERY_LIMIT,
  NOTE_SORT_FIELDS,
  NOTE_SORT_ORDERS,
} from "../core/note.ts";
import type { NoteSortField, SortOrder } from "../core/types.ts";
import { AppError } from "../errors/index.ts";

export const DEFAULT_NOTES_FILE = "data/notes.json";
export const MAX_NOTES_FILE_PATH_LENGTH = 1024;

export const ENV_VARS = {
  file: "BAE_GIHONG_NOTES_FILE",
  limit: "BAE_GIHONG_NOTES_LIMIT",
  offset: "BAE_GIHONG_NOTES_OFFSET",
  sort: "BAE_GIHONG_NOTES_SORT",
  order: "BAE_GIHONG_NOTES_ORDER",
} as const;

export interface ConfigErrorOptions {
  option?: string;
  cause?: unknown;
}

/**
 * Raised when configuration values (environment variables or defaults) are
 * missing, malformed or out of range. Configuration is validated up front so
 * users get one readable, actionable message instead of a late failure.
 */
export class ConfigError extends AppError {
  readonly option: string | undefined;

  constructor(message: string, options: ConfigErrorOptions = {}) {
    super(message, { code: "CONFIG_ERROR", cause: options.cause });
    this.name = "ConfigError";
    this.option = options.option;
  }
}

export function isConfigError(error: unknown): error is ConfigError {
  return error instanceof ConfigError;
}

export interface CliQueryConfig {
  limit: number;
  offset: number;
  sort: NoteSortField;
  order: SortOrder;
}

export interface AppConfig {
  file: string;
  query: CliQueryConfig;
}

export interface CliConfigOverrides {
  file?: string;
}

export interface ResolveCliConfigOptions {
  env?: Record<string, string | undefined>;
  overrides?: CliConfigOverrides;
}

export function defaultConfig(): AppConfig {
  return {
    file: DEFAULT_NOTES_FILE,
    query: {
      limit: DEFAULT_QUERY_LIMIT,
      offset: 0,
      sort: DEFAULT_QUERY_SORT,
      order: DEFAULT_QUERY_ORDER,
    },
  };
}

function validateFilePath(value: unknown, source: string): string {
  if (typeof value !== "string") {
    throw new ConfigError(`${source} must be a string path`, { option: source });
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new ConfigError(`${source} must be a non-empty path`, { option: source });
  }
  if (trimmed.includes("\0")) {
    throw new ConfigError(`${source} must not contain null bytes`, { option: source });
  }
  if (trimmed.length > MAX_NOTES_FILE_PATH_LENGTH) {
    throw new ConfigError(
      `${source} must be at most ${MAX_NOTES_FILE_PATH_LENGTH} characters`,
      { option: source },
    );
  }
  return trimmed;
}

function parseIntegerConfig(
  value: unknown,
  source: string,
  kind: "limit" | "offset",
): number {
  let parsed: number;
  if (typeof value === "number") {
    parsed = value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      throw new ConfigError(`${source} requires an integer value`, { option: source });
    }
    if (!/^[+-]?\d+$/.test(trimmed)) {
      throw new ConfigError(`${source} must be an integer`, { option: source });
    }
    parsed = Number(trimmed);
  } else {
    throw new ConfigError(`${source} must be an integer`, { option: source });
  }

  if (!Number.isSafeInteger(parsed)) {
    throw new ConfigError(`${source} must be an integer`, { option: source });
  }
  if (kind === "limit" && (parsed < 1 || parsed > MAX_QUERY_LIMIT)) {
    throw new ConfigError(`${source} must be between 1 and ${MAX_QUERY_LIMIT}`, {
      option: source,
    });
  }
  if (kind === "offset" && parsed < 0) {
    throw new ConfigError(`${source} must be a non-negative integer`, { option: source });
  }
  return parsed;
}

function parseEnumConfig<T extends string>(
  value: unknown,
  source: string,
  allowed: readonly T[],
): T {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if ((allowed as readonly string[]).includes(trimmed)) {
      return trimmed as T;
    }
  }
  throw new ConfigError(`${source} must be one of: ${allowed.join(", ")}`, {
    option: source,
  });
}

function resolveEnvValue<T>(
  env: Record<string, string | undefined>,
  name: string,
  parse: (value: string | undefined) => T,
  fallback: T,
): T {
  const raw = env[name];
  return raw === undefined ? fallback : parse(raw);
}

/**
 * Resolves the effective configuration with precedence:
 * CLI overrides > environment variables > built-in defaults.
 * Every value is validated; invalid values raise `ConfigError` naming the source.
 */
export function resolveCliConfig(options: ResolveCliConfigOptions = {}): AppConfig {
  const env = options.env ?? {};
  const overrides = options.overrides ?? {};

  const file =
    overrides.file !== undefined
      ? validateFilePath(overrides.file, "--file")
      : env[ENV_VARS.file] !== undefined
        ? validateFilePath(env[ENV_VARS.file], ENV_VARS.file)
        : DEFAULT_NOTES_FILE;

  const limit = resolveEnvValue(
    env,
    ENV_VARS.limit,
    (value) => parseIntegerConfig(value, ENV_VARS.limit, "limit"),
    DEFAULT_QUERY_LIMIT,
  );
  const offset = resolveEnvValue(
    env,
    ENV_VARS.offset,
    (value) => parseIntegerConfig(value, ENV_VARS.offset, "offset"),
    0,
  );
  const sort = resolveEnvValue(
    env,
    ENV_VARS.sort,
    (value) => parseEnumConfig(value, ENV_VARS.sort, NOTE_SORT_FIELDS),
    DEFAULT_QUERY_SORT,
  );
  const order = resolveEnvValue(
    env,
    ENV_VARS.order,
    (value) => parseEnumConfig(value, ENV_VARS.order, NOTE_SORT_ORDERS),
    DEFAULT_QUERY_ORDER,
  );

  return { file, query: { limit, offset, sort, order } };
}
