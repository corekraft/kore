import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const HANDOFF_LIMIT = 1000;

interface HandoffRecord {
  turn: number;
  text: string;
}

function handoffFile(root: string, slice: number): string {
  if (!Number.isInteger(slice) || slice < 1) {
    throw new Error(
      `A slice is a whole number such as 10046, not ${slice}. Pass the number of the slice's issue.`,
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
        `cannot read the handoff of slice ${slice} at ${file}: ${reason}. Check that this user can read the file. ${issueLink(slice)}`,
        { cause: error },
      );
    }
    throw error;
  }
  const record = parseRecord(raw);
  if (!record) {
    throw new Error(
      `the handoff of slice ${slice} at ${file} is not a handoff record. Remove the file, then keep the handoff again. ${issueLink(slice)}`,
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

export async function keepHandoff(
  root: string,
  slice: number,
  turn: number,
  text: string,
): Promise<void> {
  const file = handoffFile(root, slice);
  if (!Number.isInteger(turn) || turn < 1) {
    throw new Error(
      `A turn is a whole number from 1, not ${turn}. Pass the turn number that the packet gave the agent.`,
    );
  }
  const characters = Array.from(text).length;
  if (characters > HANDOFF_LIMIT) {
    const excess = characters - HANDOFF_LIMIT;
    throw new Error(
      `The handoff of slice ${slice} has ${characters.toLocaleString("en-US")} characters, ${excess} over the limit of 1,000. Remove ${excess} character${excess === 1 ? "" : "s"} and keep the handoff again. Wayfinder does not cut a handoff, so the stored one stays. ${issueLink(slice)}`,
    );
  }
  const stored = await readRecord(root, slice);
  if (stored && stored.turn > turn) {
    throw new Error(
      `The handoff of slice ${slice} is from turn ${stored.turn}, newer than turn ${turn}, so this call is late and the stored handoff stays. Read the stored handoff and start from turn ${stored.turn}. ${issueLink(slice)}`,
    );
  }
  await mkdir(dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify({ turn, text }), "utf8");
  await rename(temp, file);
}

export async function readHandoff(
  root: string,
  slice: number,
): Promise<string | undefined> {
  return (await readRecord(root, slice))?.text;
}
