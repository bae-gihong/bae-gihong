import { AppError, ValidationError } from "./errors/index.ts";
import { NoteService } from "./service/note-service.ts";
import { FileNoteRepository } from "./storage/file.ts";

const DEFAULT_NOTES_FILE = "data/notes.json";

const HELP_TEXT = `bae-gihong notes CLI

Usage:
  node src/cli.ts [--file <path>] <command> [args] [options]

Commands:
  create <title> [--content <text>] [--tag <tag>]...
  list [--text <text>] [--tag <tag>] [--limit <n>] [--offset <n>] [--sort createdAt|updatedAt|title] [--order asc|desc]
  get <id>
  update <id> [--title <title>] [--content <text>] [--tag <tag>]...
  delete <id>

Global options:
  --file <path>   Notes data file (default: ${DEFAULT_NOTES_FILE})
  -h, --help      Show this help

All command output is printed as JSON.
`;

class CliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliUsageError";
  }
}

interface ParsedArgs {
  positionals: string[];
  file: string;
  content: string | undefined;
  title: string | undefined;
  tags: string[];
  text: string | undefined;
  limit: string | undefined;
  offset: string | undefined;
  sort: string | undefined;
  order: string | undefined;
  help: boolean;
}

function parseArgs(argv: string[]): ParsedArgs {
  const parsed: ParsedArgs = {
    positionals: [],
    file: DEFAULT_NOTES_FILE,
    content: undefined,
    title: undefined,
    tags: [],
    text: undefined,
    limit: undefined,
    offset: undefined,
    sort: undefined,
    order: undefined,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === undefined) {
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

    const flag = token.slice(2);
    const next = argv[index + 1];
    if (next === undefined || next.startsWith("--")) {
      throw new CliUsageError(`missing value for --${flag}`);
    }
    index += 1;

    switch (flag) {
      case "file":
        if (next.trim().length === 0) {
          throw new CliUsageError("--file requires a non-empty path");
        }
        parsed.file = next;
        break;
      case "content":
        parsed.content = next;
        break;
      case "title":
        parsed.title = next;
        break;
      case "tag":
        parsed.tags.push(next);
        break;
      case "text":
        parsed.text = next;
        break;
      case "limit":
        parsed.limit = next;
        break;
      case "offset":
        parsed.offset = next;
        break;
      case "sort":
        parsed.sort = next;
        break;
      case "order":
        parsed.order = next;
        break;
      default:
        throw new CliUsageError(`unknown option: --${flag}`);
    }
  }

  return parsed;
}

function parseNumberFlag(name: string, raw: string): number {
  if (raw.trim().length === 0) {
    throw new CliUsageError(`--${name} requires a numeric value`);
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new CliUsageError(`--${name} must be a number`);
  }
  return value;
}

function requireSingleArg(command: string, args: string[]): string | undefined {
  if (args.length > 1) {
    throw new CliUsageError(`unexpected argument for ${command}: ${args[1]}`);
  }
  return args[0];
}

function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

async function run(argv: string[]): Promise<void> {
  const parsed = parseArgs(argv);
  if (parsed.help || parsed.positionals.length === 0) {
    process.stdout.write(HELP_TEXT);
    return;
  }

  const command = parsed.positionals[0];
  const args = parsed.positionals.slice(1);
  const service = new NoteService({
    repository: new FileNoteRepository(parsed.file),
  });

  switch (command) {
    case "create": {
      const title = requireSingleArg(command, args);
      const note = await service.createNote({
        title,
        content: parsed.content,
        tags: parsed.tags,
      });
      printJson(note);
      return;
    }
    case "list": {
      if (args.length > 0) {
        throw new CliUsageError(`unexpected argument for list: ${args[0]}`);
      }
      const query: Record<string, unknown> = {};
      if (parsed.text !== undefined) {
        query.text = parsed.text;
      }
      if (parsed.tags.length > 0) {
        query.tag = parsed.tags[0];
      }
      if (parsed.limit !== undefined) {
        query.limit = parseNumberFlag("limit", parsed.limit);
      }
      if (parsed.offset !== undefined) {
        query.offset = parseNumberFlag("offset", parsed.offset);
      }
      if (parsed.sort !== undefined) {
        query.sort = parsed.sort;
      }
      if (parsed.order !== undefined) {
        query.order = parsed.order;
      }
      printJson(await service.listNotes(query));
      return;
    }
    case "get": {
      const id = requireSingleArg(command, args);
      printJson(await service.getNote(id));
      return;
    }
    case "update": {
      const id = requireSingleArg(command, args);
      const patch: Record<string, unknown> = {};
      if (parsed.title !== undefined) {
        patch.title = parsed.title;
      }
      if (parsed.content !== undefined) {
        patch.content = parsed.content;
      }
      if (parsed.tags.length > 0) {
        patch.tags = parsed.tags;
      }
      printJson(await service.updateNote(id, patch));
      return;
    }
    case "delete": {
      const id = requireSingleArg(command, args);
      await service.deleteNote(id);
      printJson({ deleted: typeof id === "string" ? id.trim() : id });
      return;
    }
    default:
      throw new CliUsageError(`unknown command: ${command}`);
  }
}

function reportError(error: unknown): void {
  if (error instanceof ValidationError) {
    process.stderr.write(`${error.message}\n`);
    for (const issue of error.issues) {
      process.stderr.write(`  - ${issue.field}: ${issue.message}\n`);
    }
    return;
  }
  if (error instanceof CliUsageError) {
    process.stderr.write(`Error: ${error.message}\n`);
    process.stderr.write("Run with --help for usage.\n");
    return;
  }
  if (error instanceof AppError) {
    process.stderr.write(`[${error.code}] ${error.message}\n`);
    return;
  }
  process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
}

run(process.argv.slice(2)).catch((error: unknown) => {
  reportError(error);
  process.exitCode = 1;
});
