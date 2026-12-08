import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Clock, CommandContext, Runner } from "../runtime/index.js";
import {
  listMerged,
  recordPath,
  replayRecord,
  writeNoneReplay,
  type NoneReplayRecord,
} from "./none-replay.js";
import { matchesNone } from "./none-replay-match.js";
import { runNoneReplay } from "./none-replay-run.js";
import { READ_WAITS_MS } from "./none-replay-retry.js";
import { checkedRule } from "./rule-bundle.js";

vi.mock("./none-replay-match.js", () => ({ matchesNone: vi.fn() }));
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

const context = { deps: { fs: {} } } as unknown as CommandContext;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listMerged).mockResolvedValue([
    { number: 1, title: "fix(a): one" },
  ]);
  vi.mocked(replayRecord).mockResolvedValue(RECORD);
  vi.mocked(checkedRule).mockResolvedValue("rule-1");
  vi.mocked(matchesNone).mockResolvedValue(true);
});

async function matchOfThePassedRule(pr: number): Promise<boolean> {
  const passed = vi.mocked(replayRecord).mock.calls[0]?.[0];
  return passed === undefined ? false : passed.matchOf(pr);
}

describe("runNoneReplay lists the window and hands it to the replay", () => {
  it("lists the merged pull requests of the repository up to the limit", async () => {
    await runNoneReplay(context, "/repo", "corekraft/kore", OPTIONS);
    expect(listMerged).toHaveBeenCalledWith(
      expect.objectContaining({
        deps: expect.objectContaining({ fs: context.deps.fs }),
      }),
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
      expect.objectContaining({
        deps: expect.objectContaining({ fs: context.deps.fs }),
      }),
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

function readingContext(inner: Runner["run"], sleep: Clock["sleep"]) {
  return {
    deps: {
      fs: {},
      runner: { run: inner },
      clock: { now: () => new Date(0), sleep },
    },
  } as unknown as CommandContext;
}

describe("runNoneReplay tries a GitHub read again after a server error", () => {
  it("reads the merged pull requests through a runner that tries again after HTTP 502, waiting on the clock", async () => {
    const inner = vi
      .fn<Runner["run"]>()
      .mockResolvedValueOnce({ code: 1, stdout: "", stderr: "HTTP 502" })
      .mockResolvedValueOnce({ code: 0, stdout: "[]", stderr: "" });
    const sleep = vi.fn<Clock["sleep"]>(async () => undefined);
    await runNoneReplay(
      readingContext(inner, sleep),
      "/repo",
      "corekraft/kore",
      OPTIONS,
    );
    const listed = vi.mocked(listMerged).mock.calls[0]?.[0];
    const answer = await listed?.deps.runner.run("gh", ["pr", "list"]);
    expect(answer?.code).toBe(0);
    expect(inner).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(READ_WAITS_MS[0]);
  });

  it("gives the match check the same runner that tries again, so its reads retry too", async () => {
    await runNoneReplay(
      readingContext(vi.fn<Runner["run"]>(), vi.fn<Clock["sleep"]>()),
      "/repo",
      "corekraft/kore",
      OPTIONS,
    );
    await matchOfThePassedRule(1);
    const listed = vi.mocked(listMerged).mock.calls[0]?.[0];
    const checked = vi.mocked(matchesNone).mock.calls[0]?.[0];
    expect(checked?.deps.runner).toBe(listed?.deps.runner);
  });
});

describe("runNoneReplay stops reading GitHub after the fixed count", () => {
  it("does not try again a client error", async () => {
    const inner = vi.fn<Runner["run"]>().mockResolvedValue({
      code: 1,
      stdout: "",
      stderr: "HTTP 404: Not Found",
    });
    const sleep = vi.fn<Clock["sleep"]>(async () => undefined);
    await runNoneReplay(
      readingContext(inner, sleep),
      "/repo",
      "corekraft/kore",
      OPTIONS,
    );
    const listed = vi.mocked(listMerged).mock.calls[0]?.[0];
    await listed?.deps.runner.run("gh", ["pr", "list"]);
    expect(inner).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});

describe("runNoneReplay records nothing when the server error never clears", () => {
  it("stops after the last try and records nothing", async () => {
    const actual =
      await vi.importActual<typeof import("./none-replay.js")>(
        "./none-replay.js",
      );
    vi.mocked(listMerged).mockImplementationOnce(actual.listMerged);
    const inner = vi.fn<Runner["run"]>().mockResolvedValue({
      code: 1,
      stdout: "",
      stderr: "HTTP 503: Service Unavailable",
    });
    const sleep = vi.fn<Clock["sleep"]>(async () => undefined);
    await expect(
      runNoneReplay(
        readingContext(inner, sleep),
        "/repo",
        "corekraft/kore",
        OPTIONS,
      ),
    ).rejects.toThrow("could not list the merged pull requests");
    expect(inner).toHaveBeenCalledTimes(READ_WAITS_MS.length + 1);
    expect(sleep).toHaveBeenCalledTimes(READ_WAITS_MS.length);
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
