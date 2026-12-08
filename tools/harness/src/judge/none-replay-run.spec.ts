import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import {
  listMerged,
  recordPath,
  replayRecord,
  writeNoneReplay,
  type NoneReplayRecord,
} from "./none-replay.js";
import { matchesNone } from "./none-replay-match.js";
import { runNoneReplay } from "./none-replay-run.js";
import { retryingRunner } from "./none-replay-retry.js";
import { checkedRule } from "./rule-bundle.js";

vi.mock("./none-replay-match.js", () => ({ matchesNone: vi.fn() }));
vi.mock("./none-replay-retry.js", () => ({ retryingRunner: vi.fn() }));
vi.mock("./rule-bundle.js", () => ({ checkedRule: vi.fn() }));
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

const sleep = vi.fn();
const context = {
  deps: { fs: {}, runner: { run: vi.fn() }, clock: { sleep } },
} as unknown as CommandContext;
const retrying = { run: vi.fn() };
const reading = { ...context, deps: { ...context.deps, runner: retrying } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listMerged).mockResolvedValue([
    { number: 1, title: "fix(a): one" },
  ]);
  vi.mocked(replayRecord).mockResolvedValue(RECORD);
  vi.mocked(checkedRule).mockResolvedValue("rule-1");
  vi.mocked(matchesNone).mockResolvedValue(true);
  vi.mocked(retryingRunner).mockReturnValue(retrying);
});

async function matchOfThePassedRule(pr: number): Promise<boolean> {
  const passed = vi.mocked(replayRecord).mock.calls[0]?.[0];
  return passed === undefined ? false : passed.matchOf(pr);
}

describe("runNoneReplay lists the window and hands it to the replay", () => {
  it("lists the merged pull requests of the repository up to the limit", async () => {
    await runNoneReplay(context, "/repo", "corekraft/kore", OPTIONS);
    expect(listMerged).toHaveBeenCalledWith(
      reading,
      "/repo",
      "corekraft/kore",
      300,
    );
  });

  it("passes the merged pull requests, the labels, the time and the checked rule to the replay", async () => {
    await runNoneReplay(context, "/repo", "corekraft/kore", OPTIONS);
    expect(replayRecord).toHaveBeenCalledWith({
      merged: [{ number: 1, title: "fix(a): one" }],
      matchOf: expect.any(Function),
      labels: { 1: "fix" },
      generatedAt: "2026-12-07T00:00:00.000Z",
      rule: "rule-1",
    });
  });
});

describe("runNoneReplay asks the match check about each pull request", () => {
  it("reports a pull request the match check matches as a match", async () => {
    await runNoneReplay(context, "/repo", "corekraft/kore", OPTIONS);
    expect(await matchOfThePassedRule(1)).toBe(true);
    expect(matchesNone).toHaveBeenCalledWith(
      reading,
      "/repo",
      "corekraft/kore",
      1,
    );
  });

  it("reports a pull request the match check refuses as not a match", async () => {
    vi.mocked(matchesNone).mockResolvedValue(false);
    await runNoneReplay(context, "/repo", "corekraft/kore", OPTIONS);
    expect(await matchOfThePassedRule(1)).toBe(false);
  });
});

describe("runNoneReplay checks the rule before it reads GitHub", () => {
  it("checks the sources of the checkout against the bundle it was given", async () => {
    await runNoneReplay(context, "/repo", "corekraft/kore", {
      ...OPTIONS,
      bundled: { "charter-paths.ts": "b" },
    });
    expect(checkedRule).toHaveBeenCalledWith(context.deps.fs, "/repo", {
      "charter-paths.ts": "b",
    });
  });
});

describe("runNoneReplay reads GitHub through the retrying runner", () => {
  it("wraps the runner it was given and waits on the clock", async () => {
    await runNoneReplay(context, "/repo", "corekraft/kore", OPTIONS);
    expect(retryingRunner).toHaveBeenCalledExactlyOnceWith(
      context.deps.runner,
      expect.any(Function),
    );
    await vi.mocked(retryingRunner).mock.calls[0]?.[1](5);
    expect(sleep).toHaveBeenCalledExactlyOnceWith(5);
  });

  it("writes no record when the merged pull requests cannot be read", async () => {
    vi.mocked(listMerged).mockRejectedValue(new Error("HTTP 503"));
    await expect(
      runNoneReplay(context, "/repo", "corekraft/kore", OPTIONS),
    ).rejects.toThrow("HTTP 503");
    expect(writeNoneReplay).not.toHaveBeenCalled();
  });

  it("writes no record when the replay stops on a failed read", async () => {
    vi.mocked(replayRecord).mockRejectedValue(new Error("HTTP 500"));
    await expect(
      runNoneReplay(context, "/repo", "corekraft/kore", OPTIONS),
    ).rejects.toThrow("HTTP 500");
    expect(writeNoneReplay).not.toHaveBeenCalled();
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
