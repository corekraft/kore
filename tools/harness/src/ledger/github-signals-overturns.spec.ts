import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventInput, LedgerEvent } from "./schema.js";
import {
  fakeClock,
  fakeFileSystem,
  fakeLedger,
  fakeRunner,
  recordsEverything,
} from "./ledger-support.js";
import { OWNER, REPO, T, defaultSignals } from "./github-signals-support.js";
import { decisionIssues, fromOverturns } from "./github-overturns.js";
import type { PollBudget } from "./github-gh.js";
import type { PollShare } from "./github-rate.js";
import { readPollCursor, writePollCursor } from "./poll-cursor.js";
import type { Runner } from "../runtime/index.js";
import { pollSignals } from "./github-signals.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./github-windowed.js", () => ({ readWindowed: vi.fn() }));
vi.mock("./github-overturns.js", () => ({
  decisionIssues: vi.fn(),
  fromOverturns: vi.fn(),
}));
vi.mock("./poll-lock.js", () => ({ acquire: vi.fn() }));
vi.mock("./poll-cursor.js", () => ({
  readPollCursor: vi.fn(),
  writePollCursor: vi.fn(),
}));

const DECISION: LedgerEvent = {
  schema: 1,
  id: "decision-1",
  source: "claude",
  kind: "decision.made",
  occurredAt: T,
  recordedAt: T,
  idea: "0008",
  label: "naming",
  number: 862,
};

const OVERTURN: EventInput = {
  id: "github:advisor.overturned:9",
  source: "github",
  kind: "advisor.overturned",
  occurredAt: T,
  number: 862,
  idea: "#862",
};

/** A budget whose runner for each share is one stand-in, so a spec can tell which share a pass was given. */
function tagged() {
  const runners = new Map<PollShare, Runner>();
  const budget: PollBudget = {
    runner: (share) => {
      const made = runners.get(share) ?? ({ share } as unknown as Runner);
      runners.set(share, made);
      return made;
    },
    spent: () => 0,
  };
  return { budget, runners };
}

/**
 * One poll over fakes; the ledger answers the decision.made listing with `decisions` and the
 * decision.defaulted listing with `defaulted`.
 */
function setup(
  decisions: LedgerEvent[] = [],
  budget?: PollBudget,
  defaulted: LedgerEvent[] = [],
) {
  const runner = fakeRunner();
  const fake = fakeLedger();
  const listed: Partial<Record<string, LedgerEvent[]>> = {
    "decision.made": decisions,
    "decision.defaulted": defaulted,
  };
  fake.list.mockImplementation((filter) =>
    Promise.resolve({
      events: listed[filter.kind ?? ""] ?? [],
      skipped: 0,
    }),
  );
  recordsEverything(fake.record);
  const fs = fakeFileSystem();
  const clock = fakeClock();
  const poll = () =>
    pollSignals({
      ledger: fake.ledger,
      runner,
      clock,
      fs,
      repo: REPO,
      owner: OWNER,
      ...(budget === undefined ? {} : { budget }),
    });
  return { runner, fake, fs, clock, poll };
}

beforeEach(() => {
  defaultSignals();
  vi.mocked(decisionIssues).mockReturnValue([]);
  vi.mocked(fromOverturns).mockResolvedValue({ events: [] });
});

describe("pollSignals: the owner's replies to advisor decisions", () => {
  it("reads the decisions from the ledger's decision.made events, not a time window", async () => {
    const { fake, poll } = setup();
    await poll();
    expect(fake.list).toHaveBeenCalledWith({ kind: "decision.made" });
  });

  it("reads the comments of each decided issue, and records the overturns they hold", async () => {
    const { runner, fake, poll } = setup([DECISION]);
    vi.mocked(decisionIssues).mockReturnValue([862]);
    vi.mocked(fromOverturns).mockResolvedValue({ events: [OVERTURN] });

    await poll();

    expect(decisionIssues).toHaveBeenCalledWith([DECISION]);
    expect(fromOverturns).toHaveBeenCalledWith(
      runner,
      REPO,
      OWNER,
      [862],
      undefined,
    );
    expect(fake.record.mock.calls.map((c) => c[0].kind)).toEqual([
      "advisor.overturned",
    ]);
  });

  it("returns the message when a decided issue's comments cannot be read, and records nothing", async () => {
    const { fake, poll } = setup([DECISION]);
    vi.mocked(decisionIssues).mockReturnValue([862]);
    vi.mocked(fromOverturns).mockResolvedValue(
      "gh api issues/862/comments failed",
    );

    expect(await poll()).toEqual({
      ok: false,
      message: "gh api issues/862/comments failed",
    });
    expect(fake.record).not.toHaveBeenCalled();
  });
});

describe("pollSignals: the owner's reopens of a decision the default closed (#2265)", () => {
  it("records the decision.overturned the overturns pass finds on a decided issue, under its own id", async () => {
    const reopened: EventInput = {
      id: "github:decision.overturned:event:9",
      source: "github",
      kind: "decision.overturned",
      occurredAt: T,
      number: 862,
    };
    const { fake, poll } = setup([DECISION]);
    vi.mocked(decisionIssues).mockReturnValue([862]);
    vi.mocked(fromOverturns).mockResolvedValue({ events: [reopened] });

    const result = await poll();

    expect(fake.record).toHaveBeenCalledTimes(1);
    expect(fake.record).toHaveBeenCalledWith(reopened);
    expect(result).toEqual({ ok: true, recorded: 1, events: [reopened] });
  });
});

describe("pollSignals: the decisions a default closed name their issues (#2265)", () => {
  it("reads the decision.defaulted events, so a decision the default closed enters the overturns pass", async () => {
    const CLOSED: LedgerEvent = {
      schema: 1,
      id: "defaulted-1",
      source: "claude",
      kind: "decision.defaulted",
      occurredAt: T,
      recordedAt: T,
      number: 863,
      wouldDefault: false,
    };
    const { runner, fake, poll } = setup([], undefined, [CLOSED]);
    vi.mocked(decisionIssues).mockReturnValue([863]);

    await poll();

    expect(fake.list).toHaveBeenCalledWith({ kind: "decision.defaulted" });
    expect(decisionIssues).toHaveBeenCalledWith([CLOSED]);
    expect(fromOverturns).toHaveBeenCalledWith(
      runner,
      REPO,
      OWNER,
      [863],
      undefined,
    );
  });

  it("leaves an audit's would-default out of the overturns pass, since its default closed nothing", async () => {
    const AUDIT: LedgerEvent = {
      schema: 1,
      id: "defaulted-2",
      source: "claude",
      kind: "decision.defaulted",
      occurredAt: T,
      recordedAt: T,
      number: 864,
      wouldDefault: true,
    };
    const { poll } = setup([DECISION], undefined, [AUDIT]);

    await poll();

    expect(decisionIssues).toHaveBeenCalledWith([DECISION]);
  });
});

describe("pollSignals: the overturns pass under its share of the budget (#2517)", () => {
  it("reads the decided issues on the overturns share, resuming after the issue the cursor names", async () => {
    vi.mocked(readPollCursor).mockResolvedValue({ overturns: 40 });
    const { budget, runners } = tagged();
    const { fs, poll } = setup([DECISION], budget);
    vi.mocked(decisionIssues).mockReturnValue([862]);

    await poll();

    expect(readPollCursor).toHaveBeenCalledWith(
      fs,
      "/repo/.kore/state/ledger.jsonl",
    );
    expect(fromOverturns).toHaveBeenCalledWith(
      runners.get("overturns"),
      REPO,
      OWNER,
      [862],
      40,
    );
  });

  it("records the lap's overturns, then keeps where it stopped in the cursor, and passes its warning on", async () => {
    vi.mocked(fromOverturns).mockResolvedValue({
      events: [OVERTURN],
      resume: 862,
      warning: "the overturns pass stopped",
    });
    const { fs, fake, poll } = setup([DECISION]);

    expect(await poll()).toEqual({
      ok: true,
      recorded: 1,
      events: [OVERTURN],
      warnings: ["the overturns pass stopped"],
    });
    expect(writePollCursor).toHaveBeenCalledWith(
      fs,
      "/repo/.kore/state/ledger.jsonl",
      { overturns: 862 },
    );
    expect(fake.record.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(writePollCursor).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("clears the overturns point once a lap finished", async () => {
    vi.mocked(readPollCursor).mockResolvedValue({ overturns: 40 });
    const { fs, poll } = setup([DECISION]);

    await poll();

    expect(writePollCursor).toHaveBeenCalledWith(
      fs,
      "/repo/.kore/state/ledger.jsonl",
      { overturns: undefined },
    );
  });

  it("leaves the cursor file alone when no point moved", async () => {
    const { poll } = setup([DECISION]);

    await poll();

    expect(writePollCursor).not.toHaveBeenCalled();
  });
});
