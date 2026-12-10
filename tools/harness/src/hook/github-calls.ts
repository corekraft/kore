import { isName } from "../ledger/index.js";
import { ghCallLabel } from "./github-call-label.js";
import { commandOf, shellText, splitSegments } from "./guard-shell.js";

export interface GhCall {
  tool_name?: unknown;
  tool_input?: unknown;
  hook_event_name?: unknown;
}

export interface GhCallFields {
  label: string;
  role?: string;
}

function commandText(input: unknown): unknown {
  return typeof input === "object" && input !== null
    ? (input as { command?: unknown }).command
    : undefined;
}

function labelsOf(command: string): string[] {
  return splitSegments(shellText(command))
    .map((segment) => commandOf(segment))
    .filter(({ name }) => name === "gh")
    .map(({ args }) => ghCallLabel(args));
}

export function ghCallFields(
  call: GhCall,
  env: Record<string, string | undefined>,
): GhCallFields[] {
  const command = commandText(call.tool_input);
  if (call.tool_name !== "Bash" || typeof command !== "string") {
    return [];
  }
  if (call.hook_event_name === "PreToolUse") {
    return [];
  }
  const role = env["KORE_ROLE"];
  const roleField = role !== undefined && isName(role) ? { role } : {};
  return labelsOf(command).map((label) => ({ label, ...roleField }));
}
