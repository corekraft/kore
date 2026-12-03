import { readFile } from "node:fs/promises";

export interface LockOwner {
  pid: number;
  host: string;
  token: string;
  acquiredAt: string;
  cwd?: string;
}

export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

export function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException).code;
}

function parseOwner(text: string): LockOwner | undefined {
  try {
    const value = JSON.parse(text) as Partial<LockOwner>;
    if (
      Number.isInteger(value.pid) &&
      typeof value.host === "string" &&
      typeof value.token === "string" &&
      typeof value.acquiredAt === "string"
    ) {
      const { cwd, ...owner } = value as LockOwner;
      return typeof cwd === "string" ? { ...owner, cwd } : owner;
    }
  } catch {}
  return undefined;
}

export async function readLock(
  lock: string,
): Promise<LockOwner | undefined | "gone"> {
  let text: string;
  try {
    text = await readFile(lock, "utf8");
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return "gone";
    }
    if (errorCode(error) === "EISDIR") {
      return undefined;
    }
    throw error;
  }
  return parseOwner(text);
}

export async function readOwner(lock: string): Promise<LockOwner | undefined> {
  const read = await readLock(lock);
  return read === "gone" ? undefined : read;
}
