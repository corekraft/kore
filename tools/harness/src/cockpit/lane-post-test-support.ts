import { vi } from "vitest";
import { lanePublishOf, type LanePublishInput } from "./lane-post.js";
import { checkedLaneRecordOf } from "./lane-publish.js";

export const NOW = "2026-03-04T10:00:00.000Z";
export const HOST = "/host/.kore/locks";
export const STAMP = `${HOST}/cockpit-lane-posted-at`;
export const RECORD = { name: "undercurrent" };
export const FLAG_PATH = "infra/environments/nonprod/flags/undercurrent.json";
export const FLAGS = `/repo/${FLAG_PATH}`;
export const MAIN_READ = [
  "gh",
  [
    "api",
    `repos/corekraft/kore/contents/${FLAG_PATH}?ref=main`,
    "-H",
    "Accept: application/vnd.github.raw+json",
  ],
  { timeoutMs: 60_000 },
];
export const flags = (value: unknown) =>
  JSON.stringify({ flags: { "undercurrent.cockpit-lane-publish": value } });

export interface RunInfo {
  databaseId: number;
  status: string;
  conclusion: string;
  url: string;
  displayTitle: string;
  createdAt?: string;
}

export interface Fake {
  dryRun?: boolean;
  last?: string;
  gh?: string;
  flagFile?: string | null;
  main?: string;
  mainError?: string;
  mainSilent?: boolean;
  lastActivityAt?: string;
  staleMs?: number;
  record?: object;
  runs?: RunInfo[];
  runAnswer?: string;
  dispatchedAnswer?: string;
  acceptRun?: number[];
  viewLog?: string;
  holds?: string[];
  env?: Record<string, string | undefined>;
  onList?: (files: Map<string, string>) => void;
  onSleep?: (files: Map<string, string>) => void;
}

const answer = (stdout: string, stderr?: string) => ({
  code: stderr === undefined ? 0 : 1,
  stdout,
  stderr: stderr ?? "",
});

function filesOf(fake: Fake) {
  const { flagFile = flags(true) } = fake;
  const files = new Map(fake.last === undefined ? [] : [[STAMP, fake.last]]);
  if (flagFile !== null) {
    files.set(FLAGS, flagFile);
  }
  for (const hold of fake.holds ?? []) {
    files.set(hold, "");
  }
  return files;
}

function fsOf(files: Map<string, string>) {
  return {
    exists: async (path: string) => files.has(path),
    readFile: async (path: string) => files.get(path)!,
    writeFile: async (path: string, text: string) => void files.set(path, text),
    createFile: async (path: string, text: string) => {
      if (files.has(path)) {
        throw Object.assign(new Error("exists"), { code: "EEXIST" });
      }
      files.set(path, text);
    },
    readdir: async (directory: string) =>
      [...files.keys()]
        .filter((path) => path.startsWith(`${directory}/`))
        .map((path) => path.slice(directory.length + 1)),
    remove: async (path: string) => void files.delete(path),
  };
}

function runnerOf(
  fake: Fake,
  files: Map<string, string>,
  runs: RunInfo[],
  logs: Map<number, string>,
) {
  const { main = flags(true) } = fake;
  return vi.fn(async (_command: string, args: readonly string[]) => {
    if (args[0] === "run" && args[1] === "list") {
      fake.onList?.(files);
      return answer(JSON.stringify(runs));
    }
    if (args[0] === "run" && args[1] === "view") {
      const id = Number(args[2]);
      return answer(
        fake.viewLog ??
          logs.get(id) ??
          `The ingest API answered with status ${fake.runAnswer ?? "202"}.`,
      );
    }
    if (args[0] === "workflow") {
      if (fake.gh !== undefined) {
        return answer("", fake.gh);
      }
      const databaseId =
        runs.reduce((max, each) => Math.max(max, each.databaseId), 100) + 1;
      runs.push({
        databaseId,
        status: "completed",
        conclusion: "success",
        url: `https://github.com/corekraft/kore/actions/runs/${databaseId}`,
        displayTitle: "cockpit-lane-post undercurrent",
        createdAt: NOW,
      });
      logs.set(
        databaseId,
        `The ingest API answered with status ${fake.dispatchedAnswer ?? fake.runAnswer ?? "202"}.`,
      );
      return answer("");
    }
    if (args[0] !== "api") {
      return answer("", fake.gh);
    }
    return fake.mainSilent === true
      ? { code: 124, stdout: "", stderr: "timed out" }
      : answer(main, fake.mainError);
  });
}

export function posting(fake: Fake = {}) {
  vi.mocked(checkedLaneRecordOf).mockResolvedValue({
    ok: true,
    record: (fake.record ??
      (fake.lastActivityAt === undefined
        ? RECORD
        : { ...RECORD, lastActivityAt: fake.lastActivityAt })) as never,
    notices: [],
  });
  const files = filesOf(fake);
  const runs: RunInfo[] = [...(fake.runs ?? [])];
  const logs = new Map<number, string>();
  const run = runnerOf(fake, files, runs, logs);
  const sleep = vi.fn(async () => {
    fake.onSleep?.(files);
  });
  const input = {
    fs: fsOf(files),
    runner: { run },
    clock: { now: () => new Date(NOW), sleep },
    env: fake.env ?? { HOME: "/host" },
    root: "/repo",
    dryRun: fake.dryRun ?? false,
    staleMs: fake.staleMs,
    acceptRun: fake.acceptRun,
  } as unknown as LanePublishInput;
  const dispatches = () =>
    run.mock.calls.filter(([, args]) => args[0] === "workflow");
  return { publish: () => lanePublishOf(input), run, sleep, files, dispatches };
}
