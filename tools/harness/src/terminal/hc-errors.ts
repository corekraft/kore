import type { RunResult } from "../runtime/index.js";
import {
  terminalError,
  type TerminalError,
  type TerminalErrorKind,
} from "./port.js";

const KINDS = new Map<string, TerminalErrorKind>([
  ["not_found", "not-found"],
  ["finished", "not-live"],
  ["live", "still-live"],
  ["name_taken", "name-taken"],
  ["status_mismatch", "status-mismatch"],
  ["invalid_params", "invalid-spec"],
]);

interface StructuredError {
  kind: string;
  message: string;
  hint?: string;
}

function isStructured(value: unknown): value is StructuredError {
  return (
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    "message" in value &&
    typeof value.kind === "string" &&
    typeof value.message === "string"
  );
}

function parseStructured(stderr: string): StructuredError | undefined {
  try {
    const parsed: unknown = JSON.parse(stderr);
    const error =
      typeof parsed === "object" && parsed !== null && "error" in parsed
        ? parsed.error
        : undefined;
    return isStructured(error) ? error : undefined;
  } catch {
    return undefined;
  }
}

export function unfinishedWait(
  reason: string,
  timeoutMs: number,
): TerminalError {
  if (reason === "timeout") {
    return terminalError(
      "timeout",
      "nothing has finished within " + timeoutMs + " ms",
      "wait longer, or check the terminal with get()",
    );
  }
  if (reason === "message") {
    return terminalError("woke", "a message woke the wait before a finish");
  }
  return terminalError(
    "unavailable",
    "wait stopped without a finished terminal (reason " + reason + ")",
  );
}

export function hcFailure(verb: string, result: RunResult): TerminalError {
  const structured =
    parseStructured(result.stdout) ?? parseStructured(result.stderr);
  if (structured !== undefined) {
    return terminalError(
      KINDS.get(structured.kind) ?? "unavailable",
      structured.message,
      structured.hint,
    );
  }
  return terminalError(
    "unavailable",
    "hc " +
      verb +
      " exited with code " +
      result.code +
      ": " +
      result.stderr.trim(),
  );
}
