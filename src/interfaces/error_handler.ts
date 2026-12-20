import type { AppError, AppErrorCode } from "../errors/index.ts";
import { ValidationError } from "../errors/index.ts";

/** Process exit codes used by the CLI entry point. */
export const CLI_EXIT_CODES = {
  SUCCESS: 0,
  FAILURE: 1,
} as const;

export type CliExitCode = (typeof CLI_EXIT_CODES)[keyof typeof CLI_EXIT_CODES];

/** Coarse categories used to pick HTTP-like status codes and readable output. */
export type CliErrorCategory =
  | "usage"
  | "config"
  | "validation"
  | "not_found"
  | "conflict"
  | "service"
  | "storage"
  | "unexpected";

/** Stable status code mapping shared by CLI output and future HTTP adapters. */
export const ERROR_STATUS_CODES: Readonly<Record<CliErrorCategory, number>> = {
  usage: 400,
  config: 400,
  validation: 400,
  not_found: 404,
  conflict: 409,
  service: 500,
  storage: 500,
  unexpected: 500,
};

/**
 * Raised by argument parsing / command dispatch for invalid user invocation.
 * Kept separate from domain `ValidationError` so the CLI can print usage hints.
 */
export class CliUsageError extends Error {
  readonly category = "usage" as const;

  constructor(message: string) {
    super(message);
    this.name = "CliUsageError";
  }
}

export function isCliUsageError(error: unknown): error is CliUsageError {
  return error instanceof CliUsageError;
}

export interface FormattedCliError {
  category: CliErrorCategory;
  code: string | null;
  statusCode: number;
  exitCode: CliExitCode;
  message: string;
  lines: string[];
  stderr: string;
}

const APP_ERROR_CATEGORIES: Readonly<Record<AppErrorCode, CliErrorCategory>> = {
  CONFIG_ERROR: "config",
  VALIDATION_ERROR: "validation",
  NOT_FOUND: "not_found",
  CONFLICT: "conflict",
  SERVICE_ERROR: "service",
  STORAGE_ERROR: "storage",
};

function readAppErrorCode(error: unknown): AppErrorCode | undefined {
  if (!(error instanceof Error) || !("code" in error)) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  if (typeof code !== "string" || !Object.hasOwn(APP_ERROR_CATEGORIES, code)) {
    return undefined;
  }
  return code as AppErrorCode;
}

/** Maps any thrown value to a coarse error category for status and output decisions. */
export function classifyError(error: unknown): CliErrorCategory {
  if (isCliUsageError(error)) {
    return "usage";
  }
  const code = readAppErrorCode(error);
  return code === undefined ? "unexpected" : APP_ERROR_CATEGORIES[code];
}

function describeUnexpected(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ?? error.message;
  }
  return String(error);
}

function describeErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return typeof error === "string" ? error : String(error);
}

function buildLines(error: unknown, category: CliErrorCategory): string[] {
  switch (category) {
    case "usage":
      return [
        `Error: ${(error as CliUsageError).message}`,
        "Run with --help for usage.",
      ];
    case "config":
      return [`[CONFIG_ERROR] ${(error as Error).message}`];
    case "validation": {
      // A domain ValidationError carries structured issues; anything else that
      // merely maps to the validation category still gets a readable message.
      if (error instanceof ValidationError) {
        const lines = [error.message];
        for (const issue of error.issues) {
          lines.push(`  - ${issue.field}: ${issue.message}`);
        }
        return lines;
      }
      const message = error instanceof Error ? error.message : String(error);
      return [message];
    }
    case "not_found":
    case "conflict":
    case "service":
    case "storage": {
      const appError = error as AppError;
      return [`[${appError.code}] ${appError.message}`];
    }
    default:
      return [describeUnexpected(error)];
  }
}

function readErrorCode(error: unknown, category: CliErrorCategory): string | null {
  if (category === "usage") {
    return "CLI_USAGE";
  }
  if (category === "config") {
    return "CONFIG_ERROR";
  }
  if (
    category === "validation" ||
    category === "not_found" ||
    category === "conflict" ||
    category === "service" ||
    category === "storage"
  ) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") {
      return code;
    }
    return category === "validation" ? "VALIDATION_ERROR" : null;
  }
  return null;
}

/**
 * Converts any thrown value into a deterministic CLI error report:
 * a category, stable status code, exit code and ready-to-print stderr lines.
 */
export function formatCliError(error: unknown): FormattedCliError {
  const category = classifyError(error);
  const lines = buildLines(error, category);
  const message =
    error instanceof Error ? error.message : typeof error === "string" ? error : String(error);

  return {
    category,
    code: readErrorCode(error, category),
    statusCode: ERROR_STATUS_CODES[category],
    exitCode: CLI_EXIT_CODES.FAILURE,
    message,
    lines,
    stderr: `${lines.join("\n")}\n`,
  };
}

export interface CliErrorWriter {
  write(text: string): unknown;
}

/** Writes the formatted error to the given stderr stream and returns the exit code. */
export function writeCliError(error: unknown, stderr: CliErrorWriter): CliExitCode {
  const formatted = formatCliError(error);
  stderr.write(formatted.stderr);
  return formatted.exitCode;
}
