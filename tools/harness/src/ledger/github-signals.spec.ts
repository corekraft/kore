import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  PATH,
  fakeClock,
  fakeFileSystem,
  fakeLedger,
  fakeRunner,
  recordsEverything,
} from "./ledger-support.js";
import { heldLock } from "./github-poll-support.js";
import {
  OWNER,
  OWNER_ACTIONS,
  REPO,
  T,
  ciMain,
  defaultSignals,
  signal,
} from "./github-signals-support.js";
import type { PollBudget } from "./github-gh.js";
import type { PollShare } from "./github-rate.js";
import { readWindowed } from "./github-windowed.js";
import { acquire } from "./poll-lock.js";
import { readPollCursor, writePollCursor } from "./poll-cursor.js";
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

/** A budget whose runner for each share is one stand-in, so a spec can tell which share a pass was given. */
function tagged(): PollBudget {
  const runners = new Map<PollShare, Runner>();
  return {
    runner: (share) => {
      const made = runners.get(share) ?? ({ share } as unknown as Runner);
      runners.set(share, made);
      return made;
    },
    spent: () => 0,
  };
}

/** One poll over fakes, holding the given recorded events; `since` and a budget only when the test gives them. */
function setup(
  known: ReturnType<typeof signal>[] = [],
  extra: { since?: string; budget?: PollBudget } = {},
) {
  const runner = fakeRunner();
  const fake = fakeLedger();
  fake.list.mockResolvedValue({ events: known, skipped: 0 });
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
      ...extra,
    });
  return { runner, fake, fs, clock, poll };
}

beforeEach(defaultSignals);

describe("pollSignals: the lock", () => {
  it("polls under its own signals lock file, beside the ledger", async () => {
    const { fs, clock, poll } = setup();
    await poll();
    expect(vi.mocked(acquire)).toHaveBeenCalledWith(
      fs,
      clock,
      `${PATH}.signals.lock`,
    );
  });

  it("reports busy, and asks GitHub nothing, when another poll holds the lock", async () => {
    const { poll } = setup();
    vi.mocked(acquire).mockResolvedValue({ ok: false, message: "held" });
    expect(await poll()).toEqual({ ok: false, message: "held" });
    expect(readWindowed).not.toHaveBeenCalled();
  });

  it("releases the lock after a listing fails", async () => {
    const { poll } = setup();
    const held = heldLock();
    vi.mocked(acquire).mockResolvedValue(held);
    vi.mocked(readWindowed).mockResolvedValue("gh api commits failed");
    expect(await poll()).toEqual({
      ok: false,
      message: "gh api commits failed",
    });
    expect(held.release).toHaveBeenCalledTimes(1);
  });
});

describe("pollSignals: what it reads", () => {
  it("reads the window with the repo, owner, --since, the recorded signals, their ids and the cursor's points", async () => {
    vi.mocked(readPollCursor).mockResolvedValue({
      signals: "2026-01-01T00:00:00Z",
      actions: "2025-12-31T00:00:00Z",
      ready: 12,
    });
    const recorded = signal("ci.main", "github:ci.main:1", `${T}.000Z`);
    const { runner, fs, clock, poll } = setup([recorded], {
      since: "2026-01-01T00:00:00Z",
    });
    await poll();
    expect(readPollCursor).toHaveBeenCalledWith(fs, PATH);
    expect(readWindowed).toHaveBeenCalledWith(
      {
        runner,
        clock,
        repo: REPO,
        owner: OWNER,
        since: "2026-01-01T00:00:00Z",
      },
      [recorded],
      new Set(["github:ci.main:1"]),
      { signals: "2026-01-01T00:00:00Z", actions: "2025-12-31T00:00:00Z" },
    );
  });

  it("reads the window on the windowed share of the budget (#2517)", async () => {
    const budget = tagged();
    const { poll } = setup([], { budget });
    await poll();
    expect(vi.mocked(readWindowed).mock.calls[0]?.[0].runner).toBe(
      budget.runner("windowed"),
    );
  });
});

describe("pollSignals: recording", () => {
  it("records in time order, skipping what the ledger holds, and carries the window's warnings", async () => {
    const { fake, poll } = setup([
      signal("owner.action", "github:owner.action:comment:5", `${T}.000Z`),
    ]);
    vi.mocked(readWindowed).mockResolvedValue({
      events: [...OWNER_ACTIONS, ciMain(3, "2026-02-09T00:00:00Z")],
      warnings: ["gh api issues/events reached back only to T"],
    });
    expect(await poll()).toEqual({
      ok: true,
      recorded: 2,
      events: [ciMain(3, "2026-02-09T00:00:00Z"), OWNER_ACTIONS[1]],
      warnings: ["gh api issues/events reached back only to T"],
    });
    expect(fake.record.mock.calls.map((c) => c[0].id)).toEqual([
      "github:ci.main:3",
      "github:owner.action:review:6",
    ]);
  });

  it("records a run listed on the edge of two days of a catch-up once (#2517)", async () => {
    const { fake, poll } = setup();
    vi.mocked(readWindowed).mockResolvedValue({
      events: [
        ciMain(11, "2026-02-11T00:00:00Z"),
        ciMain(11, "2026-02-11T00:00:00Z"),
      ],
      warnings: [],
    });
    await poll();
    expect(fake.record).toHaveBeenCalledTimes(1);
  });

  it("carries no warnings when every listing reached the window start", async () => {
    const { poll } = setup();
    vi.mocked(readWindowed).mockResolvedValue({
      events: OWNER_ACTIONS,
      warnings: [],
    });
    expect(await poll()).toEqual({
      ok: true,
      recorded: 2,
      events: OWNER_ACTIONS,
    });
  });

  it("stops at the first record the ledger refuses, and returns its message", async () => {
    const { fake, poll } = setup();
    vi.mocked(readWindowed).mockResolvedValue({
      events: OWNER_ACTIONS,
      warnings: [],
    });
    fake.record.mockResolvedValue({ ok: false, field: "kind", message: "no" });
    expect(await poll()).toEqual({ ok: false, message: "no" });
    expect(fake.record).toHaveBeenCalledTimes(1);
    expect(writePollCursor).not.toHaveBeenCalled();
  });
});

describe("pollSignals: where a catch-up resumes (#2517)", () => {
  it("keeps the first day it did not read in the cursor, once what it read is recorded", async () => {
    const { fs, fake, poll } = setup();
    vi.mocked(readWindowed).mockResolvedValue({
      events: [ciMain(9, "2026-02-09T01:00:00Z")],
      through: "2026-02-10T00:00:00Z",
      warnings: ["the window stopped"],
    });
    expect(await poll()).toMatchObject({ warnings: ["the window stopped"] });
    expect(writePollCursor).toHaveBeenCalledWith(fs, PATH, {
      signals: "2026-02-10T00:00:00Z",
    });
    expect(fake.record.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(writePollCursor).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("clears the point once the catch-up reached now", async () => {
    vi.mocked(readPollCursor).mockResolvedValue({
      signals: "2026-02-10T00:00:00Z",
    });
    const { fs, poll } = setup();
    await poll();
    expect(writePollCursor).toHaveBeenCalledWith(fs, PATH, {
      signals: undefined,
    });
  });

  it("keeps where the owner's actions start when the share ran out before them, even as the runs move on", async () => {
    const { fs, poll } = setup();
    vi.mocked(readWindowed).mockResolvedValue({
      events: [ciMain(9, "2026-02-09T01:00:00Z")],
      through: "2026-02-10T00:00:00Z",
      actionsFrom: "2026-02-08T00:00:00Z",
      warnings: [],
    });
    await poll();
    expect(writePollCursor).toHaveBeenCalledWith(fs, PATH, {
      signals: "2026-02-10T00:00:00Z",
      actions: "2026-02-08T00:00:00Z",
    });
  });

  it("clears the owner-action point once the owner's actions are read", async () => {
    vi.mocked(readPollCursor).mockResolvedValue({
      actions: "2026-02-08T00:00:00Z",
    });
    const { fs, poll } = setup();
    await poll();
    expect(writePollCursor).toHaveBeenCalledWith(fs, PATH, {
      actions: undefined,
    });
  });

  it("leaves the cursor file alone when no point moved", async () => {
    const { poll } = setup();
    await poll();
    expect(writePollCursor).not.toHaveBeenCalled();
  });
});
