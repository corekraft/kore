import { join } from "node:path";
import type { FileSystem } from "../runtime/index.js";

export const STOP_RECORD_VERSION = 1;

export interface PaneRef {
  terminal: string;
  name: string;
  cwd: string;
  labels: Record<string, string>;
}

export interface StopRecord {
  version: number;
  stoppedAt: string;
  panes: PaneRef[];
}

export type ReadStop =
  | { state: "absent" }
  | { state: "read"; record: StopRecord }
  | { state: "unreadable"; error: string };

export interface PaneStore {
  read(): Promise<ReadStop>;
  write(record: StopRecord): Promise<void>;
  clear(): Promise<void>;
}

type StoreFs = Pick<FileSystem, "exists" | "readFile" | "writeFile" | "remove">;

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function labelsOf(value: unknown): Record<string, string> | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const labels: Record<string, string> = {};
  for (const [key, label] of Object.entries(value)) {
    if (typeof label !== "string") {
      return undefined;
    }
    labels[key] = label;
  }
  return labels;
}

function paneOf(value: unknown): PaneRef | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const { terminal, name, cwd } = value;
  const labels = labelsOf(value.labels);
  if (
    typeof terminal !== "string" ||
    typeof name !== "string" ||
    typeof cwd !== "string" ||
    labels === undefined
  ) {
    return undefined;
  }
  return { terminal, name, cwd, labels };
}

export type ParsedStop = { record: StopRecord } | { error: string };

export function parseStopRecord(text: string): ParsedStop {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { error: "the stop record is not JSON" };
  }
  if (!isObject(value)) {
    return { error: "the stop record is not an object" };
  }
  if (value.version !== STOP_RECORD_VERSION) {
    return {
      error: `the stop record has version ${String(value.version)}, not ${STOP_RECORD_VERSION}`,
    };
  }
  const { stoppedAt, panes: listed } = value;
  if (typeof stoppedAt !== "string") {
    return { error: "the stop record has no stoppedAt time" };
  }
  if (!Array.isArray(listed)) {
    return { error: "the stop record has no panes list" };
  }
  const panes: PaneRef[] = [];
  for (const entry of listed) {
    const pane = paneOf(entry);
    if (pane === undefined) {
      return {
        error:
          "the stop record has a pane with no usable terminal, name, cwd or labels",
      };
    }
    panes.push(pane);
  }
  return { record: { version: STOP_RECORD_VERSION, stoppedAt, panes } };
}

export function stopRecordPath(root: string): string {
  return join(root, ".kore", "state", "agent-panes", "stop.json");
}

export function fileStopStore(fs: StoreFs, path: string): PaneStore {
  return {
    async read() {
      if (!(await fs.exists(path))) {
        return { state: "absent" };
      }
      const text = await fs.readFile(path);
      const parsed = parseStopRecord(text);
      return "error" in parsed
        ? { state: "unreadable", error: `${parsed.error} (${path})` }
        : { state: "read", record: parsed.record };
    },
    write(record) {
      return fs.writeFile(path, `${JSON.stringify(record, null, 2)}\n`);
    },
    async clear() {
      if (await fs.exists(path)) {
        await fs.remove(path);
      }
    },
  };
}
