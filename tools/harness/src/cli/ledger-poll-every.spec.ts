import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  pollEvery,
  writePollStamp,
  type Ledger,
  type PollLoop,
  type PollStep,
} from "../ledger/index.js";
import { LEDGER_PATH, ctx } from "./ledger-command-support.js";
import { bundleFile, runRound } from "./child-rounds.js";
import { pollEveryPeriod } from "./ledger-poll-every.js";

vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  pollEvery: vi.fn(),
  writePollStamp: vi.fn(),
}));
vi.mock("./child-rounds.js", () => ({
  bundleFile: vi.fn(),
  runRound: vi.fn(),
}));

const REPO = "corekraft/kore";
const SINCE = "2026-01-05T00:00:00Z";
const BUNDLE = "/repo/skills/bin/harness.mjs";
const LEDGER = { path: LEDGER_PATH } as unknown as Ledger;

const payload = (recorded: number, warnings: string[] = []) => ({
  stdout: `${JSON.stringify({ recorded, events: [], warnings })}\n`,
  stderr: "",
  code: 0,
});

const failure = (stderr: string, code = 1) => ({ stdout: "", stderr, code });

async function round(
  since?: string,
): Promise<{ step: PollStep; deps: ReturnType<typeof ctx>["deps"] }> {
  let step: PollStep = { ok: false, message: "the loop never polled" };
  vi.mocked(pollEvery).mockImplementation(async (loop: PollLoop) => {
    step = await loop.poll();
  });
  const { context, deps } = ctx();
  await pollEveryPeriod(context, LEDGER, REPO, since, 300_000);
  return { step, deps };
}

beforeEach(() => {
  vi.mocked(pollEvery).mockReset();
  vi.mocked(writePollStamp).mockReset();
  vi.mocked(runRound).mockReset();
  vi.mocked(bundleFile).mockReturnValue(BUNDLE);
  vi.mocked(runRound).mockResolvedValue(payload(2));
});

describe("pollEveryPeriod: the loop", () => {
  it("runs at the period in milliseconds, on the context's clock", async () => {
    const { context, deps } = ctx();

    await pollEveryPeriod(context, LEDGER, REPO, undefined, 300_000);
    expect(pollEvery).toHaveBeenCalledWith(
      expect.objectContaining({ everyMs: 300_000, clock: deps.clock }),
    );
  });

  it("prints each line the loop logs, to stdout", async () => {
    vi.mocked(pollEvery).mockImplementation(async (loop) => {
      loop.log("poll failed: rate");
    });
    const { context, deps } = ctx();

    await pollEveryPeriod(context, LEDGER, REPO, undefined, 300_000);
    expect(deps.stdout).toHaveBeenCalledWith("poll failed: rate\n");
  });
});

describe("pollEveryPeriod: a run with no bundle", () => {
  it("starts no loop and says how to start the bundle, since a round has nothing to run", async () => {
    vi.mocked(bundleFile).mockReturnValue(undefined);
    const { context } = ctx();

    expect(
      await pollEveryPeriod(context, LEDGER, REPO, undefined, 300_000),
    ).toBe(
      "--every starts each round as a child process of the harness bundle, and this run has no bundle file. Run it through skills/bin/harness.mjs, such as node skills/bin/harness.mjs ledger poll-github --every 300.",
    );
    expect(pollEvery).not.toHaveBeenCalled();
  });
});

describe("pollEveryPeriod: each round is a new child process of the bundle", () => {
  it("runs one JSON poll in the child, on the ledger by its absolute path and never with --every", async () => {
    const { deps } = await round();

    expect(runRound).toHaveBeenCalledWith(deps, BUNDLE, [
      "ledger",
      "poll-github",
      "--json",
      "--ledger",
      LEDGER_PATH,
      "--repo",
      REPO,
    ]);
  });

  it("gives the child the --since it was given", async () => {
    await round(SINCE);

    expect(vi.mocked(runRound).mock.calls[0]?.[2]).toEqual([
      "ledger",
      "poll-github",
      "--json",
      "--ledger",
      LEDGER_PATH,
      "--repo",
      REPO,
      "--since",
      SINCE,
    ]);
  });

  it("reports the count the child recorded", async () => {
    expect((await round()).step).toEqual({
      ok: true,
      summary: "recorded 2 github event(s)",
    });
  });

  it("adds each warning the child carried to the summary, and the round still succeeds", async () => {
    vi.mocked(runRound).mockResolvedValue(
      payload(1, ["events reached back only to T"]),
    );

    expect((await round()).step).toEqual({
      ok: true,
      summary:
        "recorded 1 github event(s)\nwarning: events reached back only to T",
    });
  });
});

describe("pollEveryPeriod: the freshness stamp", () => {
  it("stamps the ledger with the context's clock after a round that succeeds", async () => {
    const { deps } = await round();

    expect(writePollStamp).toHaveBeenCalledTimes(1);
    expect(writePollStamp).toHaveBeenCalledWith(
      deps.fs,
      deps.clock,
      LEDGER_PATH,
    );
  });

  it("writes no stamp after a round that fails, so the next session start still polls", async () => {
    vi.mocked(runRound).mockResolvedValue(
      failure(`${JSON.stringify({ error: "rate", field: "github" })}\n`),
    );
    await round();

    expect(writePollStamp).not.toHaveBeenCalled();
  });
});

describe("pollEveryPeriod: a round that fails", () => {
  it("reports the error the child printed as JSON", async () => {
    vi.mocked(runRound).mockResolvedValue(
      failure(`${JSON.stringify({ error: "rate", field: "github" })}\n`),
    );

    expect((await round()).step).toEqual({ ok: false, message: "rate" });
  });

  it("reports the child's plain stderr when it printed no JSON, so a crash is not hidden", async () => {
    vi.mocked(runRound).mockResolvedValue(failure("spawn node ENOENT\n", 127));

    expect((await round()).step).toEqual({
      ok: false,
      message: "the round exited with code 127: spawn node ENOENT",
    });
  });

  it("reports output that is not JSON from a round that exited 0, naming the output", async () => {
    vi.mocked(runRound).mockResolvedValue({
      stdout: "recorded 2 github event(s)\n",
      stderr: "",
      code: 0,
    });

    expect((await round()).step).toEqual({
      ok: false,
      message:
        "the round printed no JSON object, so no count was read: recorded 2 github event(s)",
    });
  });
});
