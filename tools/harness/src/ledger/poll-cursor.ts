import type { FileSystem } from "../runtime/index.js";
import { isTimestamp } from "./schema.js";

export interface PollCursor {
  signals?: string;
  actions?: string;
  ready?: number;
  overturns?: number;
}

export const pollCursorPath = (ledgerFile: string): string =>
  `${ledgerFile}.cursor`;

const issue = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1
    ? value
    : undefined;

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
