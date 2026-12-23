export type ErrorCode =
  | "VALIDATION_ERROR"
  | "APP_NOT_RUNNING"
  | "AUDITION_ERROR"
  | "BRIDGE_TIMEOUT"
  | "BRIDGE_UNAVAILABLE"
  | "COMMAND_UNAVAILABLE"
  | "NO_PATH"
  | "OUTCOME_UNKNOWN"
  | "RETRY"
  | "SAMPLE_RATE_MISMATCH"
  | "WRONG_DOCUMENT_TYPE"
  | "NOT_FOUND"
  | "PATH_NOT_ALLOWED"
  | "FILE_EXISTS"
  | "FILE_NOT_FOUND"
  | "CONFIRMATION_REQUIRED"
  | "INTERNAL_ERROR";

/** An error the MCP client can act on: a stable code, and a message that says what to do next. */
export class ToolError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ToolError";
  }

  toJSON(): Record<string, unknown> {
    return { code: this.code, message: this.message, details: this.details };
  }
}

export function toToolError(err: unknown): ToolError {
  if (err instanceof ToolError) return err;
  return new ToolError("INTERNAL_ERROR", err instanceof Error ? err.message : String(err));
}
