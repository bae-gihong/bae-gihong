import { resolveCliConfig } from "../../config/index.ts";
import type { AppConfig } from "../../config/index.ts";
import type { NoteQuery } from "../../core/types.ts";
import { NoteService } from "../../service/note-service.ts";
import { FileNoteRepository } from "../../storage/file.ts";
import { CLI_EXIT_CODES, CliUsageError, writeCliError } from "../error_handler.ts";
import type { CliExitCode } from "../error_handler.ts";
import { HELP_TEXT, parseCliArgs, requireAtMostOneArg } from "./args.ts";
import type { ParsedCliArgs } from "./args.ts";

export interface CliTextWriter {
  write(text: string): unknown;
}

export interface CliIo {
  stdout: CliTextWriter;
  stderr: CliTextWriter;
}

export interface RunCliOptions {
  io?: CliIo;
  env?: Record<string, string | undefined>;
  /** Optional service factory used by tests to inject fakes. */
  createService?: (config: AppConfig) => NoteService;
}

const DEFAULT_IO: CliIo = {
  stdout: process.stdout,
  stderr: process.stderr,
};

function printJson(io: CliIo, value: unknown): void {
  io.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function buildListQuery(parsed: ParsedCliArgs, config: AppConfig): NoteQuery {
  return {
    ...(parsed.text !== undefined ? { text: parsed.text } : {}),
    ...(parsed.tags.length === 1 ? { tag: parsed.tags[0] } : {}),
    limit: parsed.limit ?? config.query.limit,
    offset: parsed.offset ?? config.query.offset,
    sort: (parsed.sort ?? config.query.sort) as NoteQuery["sort"],
    order: (parsed.order ?? config.query.order) as NoteQuery["order"],
  };
}

async function executeCommand(
  parsed: ParsedCliArgs,
  config: AppConfig,
  service: NoteService,
  io: CliIo,
): Promise<void> {
  const command = parsed.positionals[0];
  const args = parsed.positionals.slice(1);

  switch (command) {
    case "create": {
      const title = requireAtMostOneArg("create", args);
      const note = await service.createNote({
        title,
        content: parsed.content,
        tags: parsed.tags,
      });
      printJson(io, note);
      return;
    }
    case "list": {
      if (args.length > 0) {
        throw new CliUsageError(`unexpected argument for list: ${args[0]}`);
      }
      printJson(io, await service.listNotes(buildListQuery(parsed, config)));
      return;
    }
    case "get": {
      const id = requireAtMostOneArg("get", args);
      printJson(io, await service.getNote(id));
      return;
    }
    case "update": {
      const id = requireAtMostOneArg("update", args);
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
      printJson(io, await service.updateNote(id, patch));
      return;
    }
    case "delete": {
      const id = requireAtMostOneArg("delete", args);
      await service.deleteNote(id);
      printJson(io, { deleted: typeof id === "string" ? id.trim() : id });
      return;
    }
    default:
      // parseCliArgs already rejects unknown commands; this guards direct callers.
      throw new CliUsageError(`unknown command: ${String(command)}`);
  }
}

/**
 * Runs the CLI with injected IO and environment.
 * Always resolves with a process exit code; errors are formatted to stderr.
 */
export async function runCli(
  argv: string[],
  options: RunCliOptions = {},
): Promise<CliExitCode> {
  const io = options.io ?? DEFAULT_IO;
  try {
    const parsed = parseCliArgs(argv);
    if (parsed.help || parsed.positionals.length === 0) {
      io.stdout.write(HELP_TEXT);
      return CLI_EXIT_CODES.SUCCESS;
    }

    const config = resolveCliConfig({
      env: options.env ?? process.env,
      overrides: parsed.file === undefined ? {} : { file: parsed.file },
    });
    const service = options.createService
      ? options.createService(config)
      : new NoteService({ repository: new FileNoteRepository(config.file) });

    await executeCommand(parsed, config, service, io);
    return CLI_EXIT_CODES.SUCCESS;
  } catch (error) {
    return writeCliError(error, io.stderr);
  }
}
