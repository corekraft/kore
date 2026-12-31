import { readFileSync } from "node:fs";

export interface ProcessTable {
  nameOf(pid: number): string | undefined;
  ancestorsOfSession(): readonly number[];
}

export type ReadProc = (path: string) => string | undefined;

const MAX_DEPTH = 64;

const missing = (error: unknown): boolean => {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "ENOENT" || code === "ESRCH";
};

const readProc: ReadProc = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (missing(error)) {
      return undefined;
    }
    throw error;
  }
};

function parentOf(status: string | undefined): number | undefined {
  const line = status?.split("\n").find((text) => text.startsWith("PPid:"));
  return line === undefined
    ? undefined
    : Number(line.slice("PPid:".length).trim());
}

export function procfsTable(
  read: ReadProc = readProc,
  sessionParent: number = process.ppid,
): ProcessTable {
  return {
    nameOf: (pid) => read(`/proc/${pid}/comm`)?.trim() || undefined,
    ancestorsOfSession() {
      const found: number[] = [];
      let pid = sessionParent;
      while (pid > 0 && found.length < MAX_DEPTH && !found.includes(pid)) {
        found.push(pid);
        pid = parentOf(read(`/proc/${pid}/status`)) ?? 0;
      }
      return found;
    },
  };
}
