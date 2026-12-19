import type { FileSystem } from "../runtime/index.js";

const USAGE =
  "Run 'harness flag app follow --app <app> --rollout-ticket <n> --series-file <path>'.";
const RESULTS: readonly string[] = ["failed", "passed", "absent"];

export type SeriesResult = "failed" | "passed" | "absent";

export interface SeriesInput {
  flag: string;
  stage: number;
  result: SeriesResult;
}

export interface FollowOptions {
  app: string;
  rolloutTicket: number;
  series: SeriesInput[];
}

export type FollowOptionsOutcome = FollowOptions | { problem: string };

type Reader = (key: string) => string | undefined;

type Parsed<T> = { value: T } | { problem: string };

export async function followOptionsOf(
  read: Reader,
  fs: Pick<FileSystem, "readFile">,
): Promise<FollowOptionsOutcome> {
  const app = textOf(read, "app");
  if ("problem" in app) {
    return app;
  }
  const ticketText = textOf(read, "rollout-ticket");
  if ("problem" in ticketText) {
    return ticketText;
  }
  const path = textOf(read, "series-file");
  if ("problem" in path) {
    return path;
  }
  const ticket = ticketOf(ticketText.value);
  if ("problem" in ticket) {
    return ticket;
  }
  const series = await seriesOf(fs, path.value);
  if ("problem" in series) {
    return series;
  }
  return { app: app.value, rolloutTicket: ticket.value, series: series.value };
}

function textOf(read: Reader, name: string): Parsed<string> {
  const value = read(name);
  return value === undefined || value === ""
    ? { problem: `Missing --${name}. ${USAGE}` }
    : { value };
}

function ticketOf(text: string): Parsed<number> {
  const value = Number(text);
  return Number.isInteger(value) && value > 0
    ? { value }
    : {
        problem: `--rollout-ticket must be a whole number above 0, such as 7. ${USAGE}`,
      };
}

async function seriesOf(
  fs: Pick<FileSystem, "readFile">,
  path: string,
): Promise<Parsed<SeriesInput[]>> {
  let text: string;
  try {
    text = await fs.readFile(path);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      problem: `Cannot read the series file ${path}: ${message}. Check the path, then run the command again.`,
    };
  }
  const items = arrayOf(text);
  if (items === undefined) {
    return {
      problem: `The series file ${path} must hold a JSON array of {flag, stage, result}.`,
    };
  }
  return itemsOf(items);
}

function arrayOf(text: string): unknown[] | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function itemsOf(items: unknown[]): Parsed<SeriesInput[]> {
  const series: SeriesInput[] = [];
  for (const [index, item] of items.entries()) {
    const parsed = itemOf(item);
    if ("problem" in parsed) {
      return {
        problem: `Series item ${index} is wrong: ${parsed.problem}.`,
      };
    }
    series.push(parsed.value);
  }
  return { value: series };
}

function itemOf(item: unknown): Parsed<SeriesInput> {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return { problem: "it must be a JSON object with flag, stage and result" };
  }
  const { flag, stage, result } = item as Record<string, unknown>;
  if (typeof flag !== "string") {
    return { problem: "flag must be text" };
  }
  if (typeof stage !== "number" || !Number.isInteger(stage) || stage < 0) {
    return { problem: "stage must be a whole number, 0 or more" };
  }
  if (typeof result !== "string" || !RESULTS.includes(result)) {
    return { problem: "result must be failed, passed or absent" };
  }
  return { value: { flag, stage, result: result as SeriesResult } };
}
