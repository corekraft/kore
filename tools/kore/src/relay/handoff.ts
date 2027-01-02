import { randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  rename,
  rmdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";

const HANDOFF_LIMIT = 1000;
const LOCK_ATTEMPTS = 25;
const LOCK_WAIT_MS = 20;
const LOCK_EXPIRY_MS = 60_000;

interface HandoffRecord {
  turn: number;
  text: string;
}

function handoffFile(root: string, slice: number): string {
  if (!Number.isInteger(slice) || slice < 1) {
    throw new Error(
      `A slice is the whole number of its issue, not ${slice}. Pass the number in the issue's link.`,
    );
  }
  return join(root, ".kore", "state", "relay", `${slice}.txt`);
}

function issueLink(slice: number): string {
  return `https://github.com/corekraft/kore/issues/${slice}`;
}

async function readRecord(
  root: string,
  slice: number,
  title: string,
): Promise<HandoffRecord | undefined> {
  const file = handoffFile(root, slice);
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return undefined;
    }
    if (code === "EACCES" || code === "EPERM") {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `cannot read the handoff of "${title}" at ${file}: ${reason}. Check that this user can read the file. ${issueLink(slice)}`,
        { cause: error },
      );
    }
    throw error;
  }
  const record = parseRecord(raw);
  if (!record) {
    throw new Error(
      `the handoff of "${title}" at ${file} is not a handoff record. Remove the file, then keep the handoff again. ${issueLink(slice)}`,
    );
  }
  return record;
}

function parseRecord(raw: string): HandoffRecord | undefined {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return undefined;
    }
    const { turn, text } = parsed as Partial<HandoffRecord>;
    return Number.isInteger(turn) && typeof text === "string"
      ? (parsed as HandoffRecord)
      : undefined;
  } catch {
    return undefined;
  }
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function isExpired(lock: string): Promise<boolean> {
  try {
    const { mtimeMs } = await stat(lock);
    return Date.now() - mtimeMs > LOCK_EXPIRY_MS;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

async function clearExpired(lock: string): Promise<void> {
  const stale = `${lock}.${randomUUID()}.stale`;
  try {
    await rename(lock, stale);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return;
    }
    throw error;
  }
  await rmdir(stale);
}

async function takeLock(
  lock: string,
  slice: number,
  title: string,
): Promise<void> {
  for (let attempt = 1; attempt <= LOCK_ATTEMPTS; attempt++) {
    try {
      await mkdir(lock);
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }
      if (await isExpired(lock)) {
        await clearExpired(lock);
        continue;
      }
      await delay(LOCK_WAIT_MS);
    }
  }
  throw new Error(
    `The handoff of "${title}" is held by another call. Wait for that call to finish, then keep the handoff again. If no call runs, the lock clears itself after one minute. ${issueLink(slice)}`,
  );
}

async function withSliceLock<T>(
  root: string,
  slice: number,
  title: string,
  work: () => Promise<T>,
): Promise<T> {
  const lock = `${handoffFile(root, slice)}.lock`;
  await takeLock(lock, slice, title);
  try {
    return await work();
  } finally {
    await rmdir(lock);
  }
}

export async function keepHandoff(
  root: string,
  slice: number,
  title: string,
  turn: number,
  text: string,
): Promise<void> {
  const file = handoffFile(root, slice);
  if (!Number.isInteger(turn) || turn < 1) {
    throw new Error(
      `A turn is a whole number from 1, not ${turn}. Pass the number of this turn.`,
    );
  }
  const characters = Array.from(text).length;
  if (characters > HANDOFF_LIMIT) {
    const excess = characters - HANDOFF_LIMIT;
    throw new Error(
      `The handoff of "${title}" has ${characters.toLocaleString("en-US")} characters, ${excess} over the limit of 1,000. Remove ${excess} character${excess === 1 ? "" : "s"} and keep the handoff again. Wayfinder does not cut a handoff, so the stored one stays. ${issueLink(slice)}`,
    );
  }
  await mkdir(dirname(file), { recursive: true });
  await withSliceLock(root, slice, title, async () => {
    const stored = await readRecord(root, slice, title);
    if (stored && stored.turn > turn) {
      throw new Error(
        `The handoff of "${title}" is from turn ${stored.turn}, newer than turn ${turn}, so this call is late and the stored handoff stays. Read the stored handoff and start from turn ${stored.turn}. ${issueLink(slice)}`,
      );
    }
    if (stored && stored.turn === turn && stored.text !== text) {
      throw new Error(
        `The stored handoff of "${title}" is turn ${turn} with other text. Keep the new text as turn ${turn + 1}. ${issueLink(slice)}`,
      );
    }
    const temp = `${file}.${randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify({ turn, text }), "utf8");
    await rename(temp, file);
  });
}

export async function readHandoff(
  root: string,
  slice: number,
  title: string,
): Promise<string | undefined> {
  return (await readRecord(root, slice, title))?.text;
}
