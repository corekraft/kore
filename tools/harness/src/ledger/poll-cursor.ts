// Where each stepped pass of `ledger poll-github` resumes (#2517). A poll has a request budget, so a
// catch-up or a per-issue pass that cannot finish in one poll records how far it got here, and the
// next poll goes on from there instead of re-reading the same start. The ledger is append-only, so
// the cursor is one small file beside it, under .kore/state.
import type { FileSystem } from "../runtime/index.js";
import { isTimestamp } from "./schema.js";

export interface PollCursor {
  /** The start of the runs and commits window a catch-up has not read yet; unset once it reached now. */
  signals?: string;
  /** Where the owner's actions start when the share ran out before they were read; unset once read. */
  actions?: string;
  /** The last issue the ready pass finished in its unfinished lap; unset once a lap finished. */
  ready?: number;
  /** The last issue the overturns pass finished in its unfinished lap; unset once a lap finished. */
  overturns?: number;
}

/** The cursor file beside a ledger file. */
export const pollCursorPath = (ledgerFile: string): string =>
  `${ledgerFile}.cursor`;

const issue = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1
    ? value
    : undefined;

/** Each pass's resume point; a point that is missing or not to be trusted reads as unset, which only restarts that pass. */
export async function readPollCursor(
  fs: FileSystem,
  ledgerFile: string,
): Promise<PollCursor> {
  const path = pollCursorPath(ledgerFile);
  if (!(await fs.exists(path))) {
    return {};
  }
  let raw: Map<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(await fs.readFile(path));
    raw = new Map(
      typeof parsed === "object" && parsed !== null
        ? Object.entries(parsed)
        : [],
    );
  } catch {
    return {};
  }
  const signals = raw.get("signals");
  const actions = raw.get("actions");
  const ready = issue(raw.get("ready"));
  const overturns = issue(raw.get("overturns"));
  return {
    ...(typeof signals === "string" && isTimestamp(signals) ? { signals } : {}),
    ...(typeof actions === "string" && isTimestamp(actions) ? { actions } : {}),
    ...(ready === undefined ? {} : { ready }),
    ...(overturns === undefined ? {} : { overturns }),
  };
}

/**
 * Sets the given passes' points and keeps the others'; a point given as undefined is cleared. The
 * file is read again just before it is written, since the records poll and the signals poll hold
 * different locks, and removed once no pass has a point.
 */
export async function writePollCursor(
  fs: FileSystem,
  ledgerFile: string,
  points: { [K in keyof PollCursor]: PollCursor[K] | undefined },
): Promise<void> {
  const path = pollCursorPath(ledgerFile);
  const merged: Record<string, unknown> = {
    ...(await readPollCursor(fs, ledgerFile)),
    ...points,
  };
  const kept = Object.fromEntries(
    Object.entries(merged).filter(([, value]) => value !== undefined),
  );
  if (Object.keys(kept).length > 0) {
    await fs.writeFile(path, `${JSON.stringify(kept)}\n`);
  } else if (await fs.exists(path)) {
    await fs.remove(path);
  }
}
