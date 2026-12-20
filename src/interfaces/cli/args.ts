import {
  DEFAULT_QUERY_LIMIT,
  DEFAULT_QUERY_ORDER,
  DEFAULT_QUERY_SORT,
  MAX_QUERY_LIMIT,
  NOTE_SORT_FIELDS,
  NOTE_SORT_ORDERS,
} from "../../core/note.ts";
import type { NoteSortField, SortOrder } from "../../core/types.ts";
import { DEFAULT_NOTES_FILE, ENV_VARS } from "../../config/index.ts";
import { CliUsageError } from "../error_handler.ts";

const CLI_COMMANDS = ["create", "list", "get", "update", "delete"] as const;
export type CliCommand = (typeof CLI_COMMANDS)[number];

export const HELP_TEXT = `bae-gihong notes CLI

Usage:
  node src/cli.ts [--file <path>] <command> [args] [options]

Commands:
  create <title> [--content <text>] [--tag <tag>]...
  list [--text <text>] [--tag <tag>] [--limit <n>] [--offset <n>] [--sort ${NOTE_SORT_FIELDS.join("|")}] [--order ${NOTE_SORT_ORDERS.join("|")}]
  get <id>
  update <id> [--title <title>] [--content <text>] [--tag <tag>]...
  delete <id>

Global options:
  --file <path>   Notes data file (default: ${DEFAULT_NOTES_FILE}; env: ${ENV_VARS.file})
  -h, --help      Show this help

Environment variables (CLI flags take precedence):
  ${ENV_VARS.file}     Notes data file (default: ${DEFAULT_NOTES_FILE})
  ${ENV_VARS.limit}    Default list page size, 1-${MAX_QUERY_LIMIT} (default: ${DEFAULT_QUERY_LIMIT})
  ${ENV_VARS.offset}   Default list offset, >= 0 (default: 0)
  ${ENV_VARS.sort}     Default list sort field: ${NOTE_SORT_FIELDS.join("|")} (default: ${DEFAULT_QUERY_SORT})
  ${ENV_VARS.order}    Default list order: ${NOTE_SORT_ORDERS.join("|")} (default: ${DEFAULT_QUERY_ORDER})

All command output is printed as JSON. Errors are written to stderr and exit with code 1.
`;

const VALUE_FLAGS: ReadonlySet<string> = new Set([
  "file",
  "content",
  "title",
  "tag",
  "text",
  "limit",
  "offset",
  "sort",
  "order",
]);

const REPEATABLE_FLAGS: ReadonlySet<string> = new Set(["tag"]);

export const COMMAND_OPTIONS: Readonly<Record<CliCommand, ReadonlySet<string>>> = {
  create: new Set(["content", "tag"]),
  list: new Set(["text", "tag", "limit", "offset", "sort", "order"]),
  get: new Set(),
  update: new Set(["title", "content", "tag"]),
  delete: new Set(),
};

export interface ParsedCliArgs {
  positionals: string[];
  file: string | undefined;
  content: string | undefined;
  title: string | undefined;
  tags: string[];
  text: string | undefined;
  limit: number | undefined;
  offset: number | undefined;
  sort: NoteSortField | undefined;
  order: SortOrder | undefined;
  help: boolean;
  provided: ReadonlySet<string>;
}

export function isCliCommand(value: string): value is CliCommand {
  return (CLI_COMMANDS as readonly string[]).includes(value);
}

function parseNumberFlag(name: string, raw: string): number {
  if (raw.trim().length === 0) {
    throw new CliUsageError(`--${name} requires a numeric value`);
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new CliUsageError(`--${name} must be a number`);
  }
  if (!Number.isSafeInteger(value)) {
    throw new CliUsageError(`--${name} must be an integer`);
  }
  return value;
}

function parseEnumFlag<T extends string>(
  name: string,
  raw: string,
  allowed: readonly T[],
): T {
  const value = raw.trim();
  if (!(allowed as readonly string[]).includes(value)) {
    throw new CliUsageError(`--${name} must be one of: ${allowed.join(", ")}`);
  }
  return value as T;
}

/**
 * Parses CLI arguments strictly:
 * - `--` ends option parsing so titles starting with `-` remain usable
 * - `--flag=value` and `--flag value` are both accepted
 * - unknown, duplicate and value-less options are rejected with usage errors
 * - options that do not belong to the selected command are rejected
 */
export function parseCliArgs(argv: string[]): ParsedCliArgs {
  const parsed: ParsedCliArgs = {
    positionals: [],
    file: undefined,
    content: undefined,
    title: undefined,
    tags: [],
    text: undefined,
    limit: undefined,
    offset: undefined,
    sort: undefined,
    order: undefined,
    help: false,
    provided: new Set<string>(),
  };

  let endOfOptions = false;

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === undefined) {
      continue;
    }
    if (endOfOptions) {
      parsed.positionals.push(token);
      continue;
    }
    if (token === "--") {
      endOfOptions = true;
      continue;
    }
    if (token === "--help" || token === "-h") {
      parsed.help = true;
      continue;
    }
    if (!token.startsWith("--")) {
      parsed.positionals.push(token);
      continue;
    }

    const body = token.slice(2);
    const equalsIndex = body.indexOf("=");
    const flag = equalsIndex === -1 ? body : body.slice(0, equalsIndex);
    const inlineValue = equalsIndex === -1 ? undefined : body.slice(equalsIndex + 1);

    if (flag.length === 0 || !VALUE_FLAGS.has(flag)) {
      throw new CliUsageError(`unknown option: --${flag}`);
    }
    if (!REPEATABLE_FLAGS.has(flag) && parsed.provided.has(flag)) {
      throw new CliUsageError(`duplicate option: --${flag}`);
    }

    let value: string;
    if (inlineValue !== undefined) {
      value = inlineValue;
    } else {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith("--")) {
        throw new CliUsageError(`missing value for --${flag}`);
      }
      value = next;
      index += 1;
    }
    parsed.provided.add(flag);

    switch (flag) {
      case "file":
        if (value.trim().length === 0) {
          throw new CliUsageError("--file requires a non-empty path");
        }
        parsed.file = value;
        break;
      case "content":
        parsed.content = value;
        break;
      case "title":
        parsed.title = value;
        break;
      case "tag":
        parsed.tags.push(value);
        break;
      case "text":
        parsed.text = value;
        break;
      case "limit":
        parsed.limit = parseNumberFlag("limit", value);
        break;
      case "offset":
        parsed.offset = parseNumberFlag("offset", value);
        break;
      case "sort":
        parsed.sort = parseEnumFlag("sort", value, NOTE_SORT_FIELDS);
        break;
      case "order":
        parsed.order = parseEnumFlag("order", value, NOTE_SORT_ORDERS);
        break;
      default:
        throw new CliUsageError(`unknown option: --${flag}`);
    }
  }

  if (parsed.help || parsed.positionals.length === 0) {
    return parsed;
  }

  const command = parsed.positionals[0];
  if (command === undefined || command.trim().length === 0) {
    throw new CliUsageError("command must not be empty");
  }
  if (!isCliCommand(command)) {
    throw new CliUsageError(`unknown command: ${command}`);
  }

  const allowed = COMMAND_OPTIONS[command];
  for (const flag of parsed.provided) {
    if (flag === "file") {
      continue;
    }
    if (!allowed.has(flag)) {
      throw new CliUsageError(`option --${flag} is not valid for ${command}`);
    }
  }
  if (command === "list" && parsed.tags.length > 1) {
    throw new CliUsageError("list accepts at most one --tag");
  }

  return parsed;
}

/** Ensures a command receives at most one positional argument. */
export function requireAtMostOneArg(command: string, args: string[]): string | undefined {
  if (args.length > 1) {
    throw new CliUsageError(`unexpected argument for ${command}: ${args[1]}`);
  }
  return args[0];
}
