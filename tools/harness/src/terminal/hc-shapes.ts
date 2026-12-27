type HcStatus = string | { app?: string; state?: string | null } | null;

export interface HcTerminal {
  address: string;
  name?: string | null;
  parent?: string | null;
  state: "live" | "finished";
  status?: HcStatus;
  turn?: number;
  exit_code?: number | null;
  labels?: Record<string, string>;
  argv?: string[] | null;
  created_ms?: number;
  cwd: string;
}

export interface HcWait {
  terminal: string;
  ended: boolean;
  reason: string;
  children: { terminal: string; reason: string }[];
}

export interface HcList {
  terminals: HcTerminal[];
}

export interface HcRead {
  text: string;
}

export interface HcRemoved {
  removed: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return isRecord(value);
}

export function isHcTerminal(value: unknown): value is HcTerminal {
  return (
    isRecord(value) &&
    typeof value.address === "string" &&
    typeof value.cwd === "string"
  );
}

export function isHcList(value: unknown): value is HcList {
  return (
    isRecord(value) &&
    Array.isArray(value.terminals) &&
    value.terminals.every(isHcTerminal)
  );
}

export function isHcWait(value: unknown): value is HcWait {
  return (
    isRecord(value) &&
    typeof value.terminal === "string" &&
    typeof value.ended === "boolean" &&
    typeof value.reason === "string" &&
    Array.isArray(value.children) &&
    value.children.every(
      (child: unknown) =>
        isRecord(child) &&
        typeof child.terminal === "string" &&
        typeof child.reason === "string",
    )
  );
}

export function isHcRead(value: unknown): value is HcRead {
  return isRecord(value) && typeof value.text === "string";
}

export function isHcRemoved(value: unknown): value is HcRemoved {
  return isRecord(value) && typeof value.removed === "string";
}
