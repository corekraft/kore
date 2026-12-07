import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { parseDiff } from "./diff.js";
import { NONE } from "./declaration.js";
import { withManifestSides } from "./manifest-source.js";
import {
  listMerged,
  recordPath,
  replayRecord,
  writeNoneReplay,
  type NoneReplayRecord,
} from "./none-replay.js";
import { runNoneReplay } from "./none-replay-run.js";
import { readDiff, readPr } from "./pr-read.js";
import { hintsOf } from "./precheck-pattern.js";
import { assess } from "./verdict.js";

vi.mock("./diff.js", () => ({ parseDiff: vi.fn(() => []) }));
vi.mock("./manifest-source.js", () => ({ withManifestSides: vi.fn() }));
vi.mock("./precheck-pattern.js", () => ({ hintsOf: vi.fn() }));
vi.mock("./pr-read.js", () => ({
  apiFor: vi.fn(() => vi.fn()),
  readDiff: vi.fn(),
  readPr: vi.fn(),
}));
vi.mock("./verdict.js", () => ({ assess: vi.fn() }));
vi.mock("./none-rule.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./none-rule.js")>()),
  ruleFilesOf: vi.fn(async () => ({})),
}));
vi.mock("./none-replay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./none-replay.js")>()),
  listMerged: vi.fn(),
  replayRecord: vi.fn(),
  writeNoneReplay: vi.fn(),
}));

const RECORD: NoneReplayRecord = {
  rule: "rule-1",
  generatedAt: "2026-12-07T00:00:00.000Z",
  scanned: 1,
  matches: [],
  labels: {},
  reverted: [],
  result: "widen",
  reasons: ["only 1 merged pull requests were read"],
};

const OPTIONS = {
  limit: 300,
  labels: { 1: "fix" as const },
  generatedAt: "2026-12-07T00:00:00.000Z",
  bundled: {},
};

const context = { deps: { fs: {} } } as unknown as CommandContext;

beforeEach(() => {
  vi.mocked(listMerged).mockResolvedValue([
    { number: 1, title: "fix(a): one" },
  ]);
  vi.mocked(replayRecord).mockResolvedValue(RECORD);
  vi.mocked(readPr).mockResolvedValue({ number: 1 } as never);
  vi.mocked(readDiff).mockResolvedValue({ local: false, text: "" } as never);
  vi.mocked(withManifestSides).mockImplementation(async (files) => [...files]);
  vi.mocked(hintsOf).mockResolvedValue({ closedIssues: [] });
  vi.mocked(assess).mockReturnValue({
    patternMatches: true,
    clusterFacing: false,
    unverified: [],
  });
});

async function matchOfThePassedRule(pr: number): Promise<boolean> {
  const passed = vi.mocked(replayRecord).mock.calls[0]?.[0];
  return passed === undefined ? false : passed.matchOf(pr);
}

describe("runNoneReplay lists the window and hands it to the replay", () => {
  it("lists the merged pull requests of the repository up to the limit", async () => {
    await runNoneReplay(context, "/repo", "corekraft/kore", OPTIONS);
    expect(listMerged).toHaveBeenCalledWith(
      context,
      "/repo",
      "corekraft/kore",
      300,
    );
  });

  it("passes the merged pull requests, the labels and the time to the replay", async () => {
    await runNoneReplay(context, "/repo", "corekraft/kore", OPTIONS);
    expect(replayRecord).toHaveBeenCalledWith({
      merged: [{ number: 1, title: "fix(a): one" }],
      matchOf: expect.any(Function),
      labels: { 1: "fix" },
      generatedAt: "2026-12-07T00:00:00.000Z",
      rule: expect.any(String),
    });
  });
});

describe("runNoneReplay asks the built none rule about each pull request", () => {
  it("reads the pull request and its diff, and reports whether the none rule matches it", async () => {
    await runNoneReplay(context, "/repo", "corekraft/kore", OPTIONS);
    expect(await matchOfThePassedRule(1)).toBe(true);
    expect(readPr).toHaveBeenCalledWith(context, "/repo", "corekraft/kore", 1);
    expect(parseDiff).toHaveBeenCalledWith("");
    expect(hintsOf).toHaveBeenCalledWith(
      NONE,
      expect.any(Function),
      "corekraft/kore",
      {
        number: 1,
      },
      [],
    );
    expect(assess).toHaveBeenCalledWith(NONE, { closedIssues: [] }, []);
  });

  it("reports a pull request the none rule refuses as not a match", async () => {
    vi.mocked(assess).mockReturnValue({
      patternMatches: false,
      clusterFacing: false,
      unverified: [],
    });
    await runNoneReplay(context, "/repo", "corekraft/kore", OPTIONS);
    expect(await matchOfThePassedRule(1)).toBe(false);
  });
});

describe("runNoneReplay writes the record under the checkout", () => {
  it("writes the record the replay returns, and returns the path it wrote", async () => {
    const result = await runNoneReplay(
      context,
      "/repo",
      "corekraft/kore",
      OPTIONS,
    );
    expect(writeNoneReplay).toHaveBeenCalledWith(
      context.deps.fs,
      "/repo",
      RECORD,
    );
    expect(result).toEqual({ record: RECORD, path: recordPath("/repo") });
  });
});
