import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  pollEvery,
  pollGithub,
  writePollStamp,
  type GithubPollResult,
} from "../ledger/index.js";
import { mainRoot } from "../runtime/index.js";
import { ledgerCommands } from "./ledger-commands.js";
import {
  GITHUB_EVENT,
  LEDGER_PATH,
  MAIN,
  ctx,
} from "./ledger-command-support.js";
import { pollOutcomeSignals, repoOf } from "./poll-helpers.js";

// The poll, the loop, the stamp and the main root are doubles: their own specs cover them (ADR 0098).
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  Ledger: vi.fn(function fakeLedger() {
    return { path: LEDGER_PATH };
  }),
  pollGithub: vi.fn(),
  pollEvery: vi.fn(),
  writePollStamp: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));
vi.mock("./poll-helpers.js");

const poll = (context: ReturnType<typeof ctx>["context"]) =>
  ledgerCommands["poll-github"]?.run(context);

const GOOD_RECORDS: GithubPollResult = {
  ok: true,
  recorded: 1,
  events: [GITHUB_EVENT],
};
const GOOD_SIGNALS = {
  ok: true as const,
  recorded: 1,
  events: [GITHUB_EVENT],
};

beforeEach(() => {
  for (const double of [
    pollGithub,
    pollOutcomeSignals,
    pollEvery,
    writePollStamp,
  ]) {
    vi.mocked(double).mockReset();
  }
  vi.mocked(mainRoot).mockResolvedValue(MAIN);
  vi.mocked(repoOf).mockReturnValue("corekraft/kore");
  vi.mocked(pollGithub).mockResolvedValue(GOOD_RECORDS);
  vi.mocked(pollOutcomeSignals).mockResolvedValue(GOOD_SIGNALS);
});

describe("ledger poll-github: the freshness stamp (#2408)", () => {
  it("stamps the ledger with the time the poll finished, once it succeeds", async () => {
    const { context, deps } = ctx();

    expect(await poll(context)).toBe(0);
    expect(writePollStamp).toHaveBeenCalledTimes(1);
    expect(writePollStamp).toHaveBeenCalledWith(
      deps.fs,
      deps.clock,
      LEDGER_PATH,
    );
  });

  it("stamps nothing when GitHub's poll fails", async () => {
    vi.mocked(pollGithub).mockResolvedValue({ ok: false, message: "down" });

    expect(await poll(ctx().context)).toBe(1);
    expect(writePollStamp).not.toHaveBeenCalled();
  });

  it("stamps nothing when the outcome signals fail, so a half poll never reads as fresh", async () => {
    vi.mocked(pollOutcomeSignals).mockResolvedValue({
      ok: false,
      message: "bad owner",
      field: "config",
    });

    expect(await poll(ctx().context)).toBe(1);
    expect(writePollStamp).not.toHaveBeenCalled();
  });
});

describe("ledger poll-github: --every runs the poll on a period (#2408)", () => {
  it.each(["0", "-5", "1.5", "five", ""])(
    "refuses --every %j before polling, with exit 2",
    async (every) => {
      const { context, deps } = ctx({ every });

      expect(await poll(context)).toBe(2);
      expect(deps.stderr).toHaveBeenCalledWith(
        `Invalid --every "${every}". Use a whole number of seconds, such as 300.\n`,
      );
      expect(pollGithub).not.toHaveBeenCalled();
      expect(pollEvery).not.toHaveBeenCalled();
    },
  );

  it("runs each poll through the loop every --every seconds, and prints the loop's lines", async () => {
    vi.mocked(pollEvery).mockImplementation(async (loop) => {
      loop.log("recorded 2 github event(s)");
    });
    const { context, deps } = ctx({ every: "300" });

    expect(await poll(context)).toBe(0);
    expect(pollEvery).toHaveBeenCalledWith(
      expect.objectContaining({ everyMs: 300_000, clock: deps.clock }),
    );
    expect(deps.stdout).toHaveBeenCalledWith("recorded 2 github event(s)\n");
  });

  it("reports each loop poll as its summary, or as its failure message", async () => {
    const steps: unknown[] = [];
    vi.mocked(pollEvery).mockImplementation(async (loop) => {
      steps.push(await loop.poll());
      vi.mocked(pollGithub).mockResolvedValue({ ok: false, message: "rate" });
      steps.push(await loop.poll());
    });

    await poll(ctx({ every: "300" }).context);

    expect(steps).toEqual([
      { ok: true, summary: "recorded 2 github event(s)" },
      { ok: false, message: "rate" },
    ]);
  });

  it("stamps only the loop's polls that succeed", async () => {
    vi.mocked(pollEvery).mockImplementation(async (loop) => {
      await loop.poll();
      vi.mocked(pollGithub).mockResolvedValue({ ok: false, message: "down" });
      await loop.poll();
    });

    await poll(ctx({ every: "300" }).context);

    expect(writePollStamp).toHaveBeenCalledTimes(1);
  });

  it("runs no loop without --every, and polls once", async () => {
    expect(await poll(ctx().context)).toBe(0);
    expect(pollEvery).not.toHaveBeenCalled();
    expect(pollGithub).toHaveBeenCalledTimes(1);
  });
});
