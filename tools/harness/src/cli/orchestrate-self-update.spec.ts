import { beforeEach, describe, expect, it, vi } from "vitest";
import { Ledger, pollEvery, type PollLoop } from "../ledger/index.js";
import { mainRoot } from "../runtime/index.js";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import { bundleFile, parseEvery, runRound } from "./child-rounds.js";
import { selfUpdateCommand } from "./orchestrate-self-update.js";
import { describeUpdateFailure, selfUpdater } from "./orchestrate-tick-loop.js";

vi.mock("../ledger/index.js", () => ({
  DEFAULT_LEDGER: ".kore/state/ledger.jsonl",
  Ledger: vi.fn(),
  pollEvery: vi.fn(),
}));
vi.mock("../runtime/index.js", () => ({ mainRoot: vi.fn() }));
vi.mock("./child-rounds.js", () => ({
  bundleFile: vi.fn(),
  parseEvery: vi.fn(),
  runRound: vi.fn(),
}));
vi.mock("./orchestrate-tick-loop.js", () => ({
  describeUpdateFailure: vi.fn(),
  selfUpdater: vi.fn(),
}));

const BUNDLE = "/repo/skills/bin/harness.mjs";

function setup(options: Record<string, string | boolean> = {}, json = false) {
  const out: string[] = [];
  const err: string[] = [];
  const deps = {
    root: () => Promise.resolve("/repo"),
    clock: { now: vi.fn(), sleep: vi.fn() },
    fs: {},
    ids: { next: vi.fn() },
    stdout: (text: string) => out.push(text),
    stderr: (text: string) => err.push(text),
  } as unknown as CliDeps;
  const context = { json, options, deps } as CommandContext;
  return { context, deps, out, err };
}

function stubUpdater(run: () => Promise<void> = () => Promise.resolve()) {
  const update = vi.fn(run);
  vi.mocked(selfUpdater).mockReturnValue({ run: update } as never);
  return update;
}

function capturedLoop(): PollLoop {
  return vi.mocked(pollEvery).mock.calls[0]![0];
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(mainRoot).mockResolvedValue("/main");
  vi.mocked(parseEvery).mockReturnValue(undefined);
  vi.mocked(bundleFile).mockReturnValue(BUNDLE);
  vi.mocked(Ledger).mockImplementation(function () {
    return { path: "/main/.kore/state/ledger.jsonl" } as never;
  });
});

describe("orchestrate self-update: one pass", () => {
  it("refuses --json before it updates anything, since the pass reports plain lines", async () => {
    const update = stubUpdater();
    const { context, err } = setup({}, true);

    expect(await selfUpdateCommand.run(context)).toBe(2);
    expect(err.join("")).toBe(
      "orchestrate self-update prints plain lines and cannot take --json. Drop --json, and read the tick.self-update-failed events in the ledger for a failure that needs a machine-readable record.\n",
    );
    expect(update).not.toHaveBeenCalled();
  });

  it("runs one update pass for this checkout, recording failures in the main checkout's ledger", async () => {
    const update = stubUpdater();
    const { context, deps } = setup();

    expect(await selfUpdateCommand.run(context)).toBe(0);
    expect(Ledger).toHaveBeenCalledWith(
      deps.fs,
      deps.clock,
      deps.ids,
      "/main/.kore/state/ledger.jsonl",
    );
    expect(selfUpdater).toHaveBeenCalledWith(
      deps,
      "/repo",
      vi.mocked(Ledger).mock.results[0]!.value,
    );
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("starts no loop and no child process when --every is not given", async () => {
    stubUpdater();
    const { context } = setup();

    await selfUpdateCommand.run(context);
    expect(pollEvery).not.toHaveBeenCalled();
    expect(runRound).not.toHaveBeenCalled();
  });

  it("prints a failure the update step can explain, and exits 1", async () => {
    const failure = new Error("spawn mise ENOENT");
    stubUpdater(() => Promise.reject(failure));
    vi.mocked(describeUpdateFailure).mockReturnValue("install mise\n");
    const { context, err } = setup();

    expect(await selfUpdateCommand.run(context)).toBe(1);
    expect(describeUpdateFailure).toHaveBeenCalledWith(failure);
    expect(err.join("")).toBe("install mise\n");
  });

  it("lets an error the update step cannot explain reach the caller", async () => {
    const odd = new RangeError("odd");
    stubUpdater(() => Promise.reject(odd));
    vi.mocked(describeUpdateFailure).mockImplementation(() => {
      throw odd;
    });

    await expect(selfUpdateCommand.run(setup().context)).rejects.toBe(odd);
  });
});

describe("orchestrate self-update --every: each round is a new child process", () => {
  it("refuses a period that is not a whole number of seconds, before it updates anything", async () => {
    vi.mocked(parseEvery).mockReturnValue({ error: "Invalid --every" });
    const update = stubUpdater();
    const { context, err } = setup({ every: "soon" });

    expect(await selfUpdateCommand.run(context)).toBe(2);
    expect(err.join("")).toBe("Invalid --every\n");
    expect(update).not.toHaveBeenCalled();
    expect(pollEvery).not.toHaveBeenCalled();
  });

  it("refuses when the run knows no bundle to start, and says how to start one", async () => {
    vi.mocked(parseEvery).mockReturnValue({ ms: 60_000 });
    vi.mocked(bundleFile).mockReturnValue(undefined);
    const { context, err } = setup({ every: "60" });

    expect(await selfUpdateCommand.run(context)).toBe(1);
    expect(err.join("")).toBe(
      "--every starts each round as a child process of the harness bundle, and this run has no bundle file. Run it through skills/bin/harness.mjs, such as node skills/bin/harness.mjs orchestrate self-update --every 60.\n",
    );
    expect(pollEvery).not.toHaveBeenCalled();
  });

  it("loops at the period on the context clock, and logs each line to stdout", async () => {
    vi.mocked(parseEvery).mockReturnValue({ ms: 60_000 });
    const { context, deps, out } = setup({ every: "60" });

    expect(await selfUpdateCommand.run(context)).toBe(0);
    expect(capturedLoop()).toMatchObject({
      everyMs: 60_000,
      clock: deps.clock,
    });
    capturedLoop().log("one line");
    expect(out.join("")).toBe("one line\n");
  });
});

describe("orchestrate self-update --every: what a round reports", () => {
  it("runs each round as a child of the bundle without --every, and never updates in its own process", async () => {
    vi.mocked(parseEvery).mockReturnValue({ ms: 60_000 });
    vi.mocked(runRound).mockResolvedValue({
      stdout: "Updated main to abc and rebuilt the harness bundle.\n",
      stderr: "",
      code: 0,
    });
    const update = stubUpdater();
    const { context, deps } = setup({ every: "60" });

    await selfUpdateCommand.run(context);
    expect(await capturedLoop().poll()).toEqual({
      ok: true,
      summary: "Updated main to abc and rebuilt the harness bundle.",
    });
    expect(runRound).toHaveBeenCalledWith(deps, BUNDLE, [
      "orchestrate",
      "self-update",
    ]);
    expect(update).not.toHaveBeenCalled();
  });

  it("says a quiet round had nothing to update, and forwards what the round wrote to stderr", async () => {
    vi.mocked(parseEvery).mockReturnValue({ ms: 60_000 });
    vi.mocked(runRound).mockResolvedValue({
      stdout: "",
      stderr: "git fetch failed\n",
      code: 0,
    });
    const { context, err } = setup({ every: "60" });

    await selfUpdateCommand.run(context);
    expect(await capturedLoop().poll()).toEqual({
      ok: true,
      summary: "nothing to update",
    });
    expect(err.join("")).toBe("git fetch failed\n");
  });

  it("reports a round that exits non-zero as a failed round, so the loop goes on", async () => {
    vi.mocked(parseEvery).mockReturnValue({ ms: 60_000 });
    vi.mocked(runRound).mockResolvedValue({
      stdout: "",
      stderr: "install mise\n",
      code: 1,
    });
    const { context, err } = setup({ every: "60" });

    await selfUpdateCommand.run(context);
    expect(await capturedLoop().poll()).toEqual({
      ok: false,
      message: "the round exited with code 1: install mise",
    });
    expect(err.join("")).toBe("");
  });
});

describe("orchestrate self-update help", () => {
  it("says every round is a child process, so the next round runs a rebuilt bundle", () => {
    expect(selfUpdateCommand.help.flags["every"]).toContain("child process");
    expect(selfUpdateCommand.options).toEqual({ every: "string" });
  });
});
