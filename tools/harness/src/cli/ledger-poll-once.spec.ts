import { beforeEach, describe, expect, it, vi } from "vitest";
import { pollGithub, writePollStamp, type Ledger } from "../ledger/index.js";
import { GITHUB_EVENT, LEDGER_PATH, ctx } from "./ledger-command-support.js";
import { pollOnce } from "./ledger-poll-once.js";
import { pollOutcomeSignals } from "./poll-helpers.js";

// The GitHub poll, the outcome signals and the stamp are doubles: their own specs cover them (ADR 0098).
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  pollGithub: vi.fn(),
  writePollStamp: vi.fn(),
}));
vi.mock("./poll-helpers.js");

const REPO = "corekraft/kore";
const LEDGER = { path: LEDGER_PATH } as unknown as Ledger;
const RECORDS = { ok: true as const, recorded: 1, events: [GITHUB_EVENT] };
const SIGNALS = { ok: true as const, recorded: 1, events: [GITHUB_EVENT] };

beforeEach(() => {
  for (const double of [pollGithub, pollOutcomeSignals, writePollStamp]) {
    vi.mocked(double).mockReset();
  }
  vi.mocked(pollGithub).mockResolvedValue(RECORDS);
  vi.mocked(pollOutcomeSignals).mockResolvedValue(SIGNALS);
});

describe("pollOnce: the GitHub records, then the outcome signals", () => {
  it("returns the records' events, then the signals' events, once both succeed", async () => {
    const { context } = ctx();

    expect(await pollOnce(context, LEDGER, REPO, undefined)).toEqual({
      ok: true,
      events: [GITHUB_EVENT, GITHUB_EVENT],
    });
  });

  it("asks GitHub for the repo, and bounds it by --since only when one is given", async () => {
    const { context } = ctx();

    await pollOnce(context, LEDGER, REPO, "2026-01-05T00:00:00Z");
    expect(pollGithub).toHaveBeenLastCalledWith(
      expect.objectContaining({ repo: REPO, since: "2026-01-05T00:00:00Z" }),
    );

    await pollOnce(context, LEDGER, REPO, undefined);
    expect(vi.mocked(pollGithub).mock.lastCall?.[0]).not.toHaveProperty(
      "since",
    );
  });
});

describe("pollOnce: the freshness stamp follows a poll that succeeds", () => {
  it("stamps the ledger with the deps' clock once both halves succeed", async () => {
    const { context, deps } = ctx();

    await pollOnce(context, LEDGER, REPO, undefined);

    expect(writePollStamp).toHaveBeenCalledTimes(1);
    expect(writePollStamp).toHaveBeenCalledWith(
      deps.fs,
      deps.clock,
      LEDGER_PATH,
    );
  });

  it("stamps nothing and names GitHub when the records fail", async () => {
    vi.mocked(pollGithub).mockResolvedValue({ ok: false, message: "down" });

    expect(await pollOnce(ctx().context, LEDGER, REPO, undefined)).toEqual({
      ok: false,
      message: "down",
      field: "github",
    });
    expect(pollOutcomeSignals).not.toHaveBeenCalled();
    expect(writePollStamp).not.toHaveBeenCalled();
  });

  it("stamps nothing and names the signal's own field when the signals fail", async () => {
    vi.mocked(pollOutcomeSignals).mockResolvedValue({
      ok: false,
      message: "bad owner",
      field: "config",
    });

    expect(await pollOnce(ctx().context, LEDGER, REPO, undefined)).toEqual({
      ok: false,
      message: "bad owner",
      field: "config",
    });
    expect(writePollStamp).not.toHaveBeenCalled();
  });
});
