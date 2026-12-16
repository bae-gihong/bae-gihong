/**
 * Machine-readable categories for validation failures.
 * Every issue raised by the validation layer carries one of these codes
 * so callers can branch on the failure kind without parsing messages.
 */
export type ValidationIssueCode =
  | "REQUIRED"
  | "INVALID_TYPE"
  | "EMPTY"
  | "TOO_LONG"
  | "TOO_MANY_ITEMS"
  | "OUT_OF_RANGE"
  | "INVALID_FORMAT"
  | "UNKNOWN_FIELD";

export interface ValidationIssue {
  field: string;
  message: string;
  code?: ValidationIssueCode;
}

export interface ValidationErrorDetails {
  issues: ValidationIssue[];
}

/** Build a structured validation issue, omitting `code` when it is not supplied. */
export function createValidationIssue(
  field: string,
  message: string,
  code?: ValidationIssueCode,
): ValidationIssue {
  return code === undefined ? { field, message } : { field, message, code };
}

/** Copy a single issue so external callers cannot mutate stored errors. */
export function copyValidationIssue(issue: ValidationIssue): ValidationIssue {
  return createValidationIssue(issue.field, issue.message, issue.code);
}

/** Copy an issue list, preserving codes while stripping unexpected properties. */
export function copyValidationIssues(issues: readonly ValidationIssue[]): ValidationIssue[] {
  return issues.map(copyValidationIssue);
}

/** Render issues as a single human-readable line: `field: message; ...`. */
export function formatValidationIssues(issues: readonly ValidationIssue[]): string {
  return issues.map((issue) => `${issue.field}: ${issue.message}`).join("; ");
}
