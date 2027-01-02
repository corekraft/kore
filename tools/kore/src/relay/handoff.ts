import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const HANDOFF_LIMIT = 1000;

function handoffFile(root: string, slice: number): string {
  if (!Number.isInteger(slice) || slice < 1) {
    throw new Error(
      `A slice is a whole number such as 10046, not ${slice}. Pass the number of the slice's issue.`,
    );
  }
  return join(root, ".kore", "state", "relay", `${slice}.txt`);
}

export async function keepHandoff(
  root: string,
  slice: number,
  text: string,
): Promise<void> {
  const file = handoffFile(root, slice);
  const characters = Array.from(text).length;
  if (characters > HANDOFF_LIMIT) {
    const excess = characters - HANDOFF_LIMIT;
    throw new Error(
      `The handoff of slice ${slice} has ${characters.toLocaleString("en-US")} characters, ${excess} over the limit of 1,000. Remove ${excess} character${excess === 1 ? "" : "s"} and keep the handoff again. Wayfinder does not cut a handoff, so the stored one stays.`,
    );
  }
  await mkdir(dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  await writeFile(temp, text, "utf8");
  await rename(temp, file);
}

export async function readHandoff(
  root: string,
  slice: number,
): Promise<string | undefined> {
  const file = handoffFile(root, slice);
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return undefined;
    }
    if (code === "EACCES" || code === "EPERM") {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `cannot read the handoff of slice ${slice} at ${file}: ${reason}. Check that this user can read the file.`,
        { cause: error },
      );
    }
    throw error;
  }
}
