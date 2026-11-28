// The writes a retirement makes, and the put-back that leaves a refused retirement's checkout as it was (ADR 0149). Split out of flag-retire-command.ts to keep each module within the lint cap.

import { FlagError } from "../flag/index.js";
import { parseEvent } from "../ledger/index.js";
import type { FileSystem } from "../runtime/index.js";
import type { RetireEdit, RetireEdits } from "./flag-retire-edits.js";

function causeOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The flag.retired event for a flag, checked against the ledger's rules before any file is written. */
export function retiredEvent(flag: string, now: Date) {
  const event = {
    source: "claude",
    kind: "flag.retired",
    occurredAt: now.toISOString(),
    label: flag,
  };
  const checked = parseEvent(event, "input");
  if (!checked.ok) {
    throw new FlagError(
      `${flag} is not retired: its flag.retired ledger event is invalid: ${checked.message}. No file was written.`,
    );
  }
  return event;
}

/** Puts each attempted file back to the text it held before. Returns the files it could not put back, each with its cause. */
async function putBack(
  fs: FileSystem,
  base: string,
  attempted: RetireEdit[],
): Promise<string[]> {
  const failed: string[] = [];
  for (const edit of attempted) {
    try {
      await fs.writeFile(`${base}/${edit.path}`, edit.original);
    } catch (error) {
      failed.push(`${edit.path} (${causeOf(error)})`);
    }
  }
  return failed;
}

/**
 * Puts back each attempted file after `error` stopped the retirement. When a
 * file cannot be put back, refuses naming it, so it can be restored by hand,
 * and keeps `error` as the cause.
 */
async function putBackAfter(
  fs: FileSystem,
  base: string,
  attempted: RetireEdit[],
  error: unknown,
): Promise<void> {
  const failed = await putBack(fs, base, attempted);
  if (failed.length > 0) {
    throw new FlagError(
      `The retirement failed: ${causeOf(error)}. Putting back ${failed.join(", ")} also failed, so those files still hold the retirement's edit: restore their original text by hand, then rerun.`,
      { cause: error },
    );
  }
}

/**
 * Writes each rewritten overlay and then the manifest, and runs `commit`: the
 * last steps that can still refuse the retirement. When a write or the commit
 * fails, every file this run touched is put back to the text it held before,
 * so a refused retirement leaves the checkout as it was and a rerun starts
 * from the same place. A failed write is the expected failure and is refused
 * with its cause; whatever the commit throws is rethrown unchanged, so a bug
 * keeps its type and its stack.
 */
export async function writeEditsThen<T>(
  fs: FileSystem,
  base: string,
  edits: RetireEdits,
  commit: () => Promise<T>,
): Promise<T> {
  const attempted: RetireEdit[] = [];
  try {
    for (const edit of [...edits.overlays, edits.manifest]) {
      attempted.push(edit);
      await fs.writeFile(`${base}/${edit.path}`, edit.text);
    }
  } catch (error) {
    await putBackAfter(fs, base, attempted, error);
    throw new FlagError(
      `The retirement failed: ${causeOf(error)}. Every file was put back, so nothing changed: fix the cause, then rerun.`,
      { cause: error },
    );
  }
  try {
    return await commit();
  } catch (error) {
    await putBackAfter(fs, base, attempted, error);
    throw error;
  }
}
