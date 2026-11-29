import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PATH,
  fakeClock,
  fakeFileSystem,
  fakeLedger,
  fakeRunner,
  recordsEverything,
} from "./ledger-support.js";
import {
  ISSUE,
  LABEL_EVENT,
  PR,
  READY,
  answerGh,
  heldLock,
  type Gh,
} from "./github-poll-support.js";
import { acquire } from "./poll-lock.js";
import { isTimestamp } from "./schema.js";
import { readyEvents } from "./github-poll-ready.js";
import type { PollBudget } from "./github-gh.js";
import { BudgetSpent, type PollShare } from "./github-rate.js";
import { readPollCursor, writePollCursor } from "./poll-cursor.js";
import { pollGithub } from "./github-poll.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./poll-lock.js", () => ({ acquire: vi.fn() }));
vi.mock("./schema.js", () => ({ isTimestamp: vi.fn() }));
vi.mock("./github-poll-ready.js", () => ({ readyEvents: vi.fn() }));
vi.mock("./poll-cursor.js", () => ({
  readPollCursor: vi.fn(),
  writePollCursor: vi.fn(),
}));

const REPO = "corekraft/kore";

beforeEach(() => {
  vi.mocked(isTimestamp).mockReturnValue(true);
  vi.mocked(acquire).mockResolvedValue(heldLock());
  vi.mocked(readyEvents).mockResolvedValue({ events: [] });
  vi.mocked(readPollCursor).mockResolvedValue({});
  vi.mocked(writePollCursor).mockResolvedValue();
});

/** A budget whose runners are tagged with their share, each running through `runner` until it holds `left` calls. */
function shares(
  runner: ReturnType<typeof fakeRunner>,
  left: Partial<Record<PollShare, number>> = {},
) {
  const counts: Partial<Record<PollShare, number>> = { ...left };
  const runners = new Map<
    PollShare,
    { share: PollShare; run: typeof runner.run }
  >();
  const budget: PollBudget = {
    runner: (share) => {
      const made = runners.get(share) ?? {
        share,
        run: vi.fn((command: string, args: readonly string[]) => {
          const remaining = counts[share];
          if (remaining !== undefined) {
            if (remaining === 0) {
              return Promise.reject(new BudgetSpent(share, left[share] ?? 0));
            }
            counts[share] = remaining - 1;
          }
          return runner.run(command, args);
        }) as unknown as typeof runner.run,
      };
      runners.set(share, made);
      return made;
    },
    spent: () => 0,
  };
  return { budget, runners };
}

/** One poll over the gh answers, without a budget when `left` is unset, else with each share holding what `left` says. */
function setup(gh: Gh, left?: Partial<Record<PollShare, number>>) {
  const runner = fakeRunner();
  answerGh(runner, gh);
  const fake = fakeLedger();
  fake.list.mockResolvedValue({ events: [], skipped: 0 });
  recordsEverything(fake.record);
  const fs = fakeFileSystem();
  const made = left === undefined ? undefined : shares(runner, left);
  const poll = () =>
    pollGithub({
      ledger: fake.ledger,
      runner,
      clock: fakeClock(),
      fs,
      repo: REPO,
      ...(made === undefined ? {} : { budget: made.budget }),
    });
  return { runner, fake, fs, poll, runners: made?.runners ?? new Map() };
}

describe("pollGithub: under the poll's request budget (#2517)", () => {
  /** One poll over the gh answers, with the budget given. */

  it("lists issues, pull requests and label events on the windowed share, and reads readiness on the ready share", async () => {
    const { poll, runners } = setup({ issues: [], prs: [], events: [[]] }, {});

    await poll();

    expect(runners.get("windowed")?.run).toHaveBeenCalledTimes(3);
    expect(vi.mocked(readyEvents).mock.calls[0]?.[0]).toBe(
      runners.get("ready"),
    );
  });

  it("makes the same calls as an unbudgeted poll when the listings fit their share", async () => {
    const gh: Gh = { issues: [ISSUE], prs: [PR], events: LABEL_EVENT };
    const plain = setup(gh);
    await plain.poll();
    const { runner, poll } = setup(gh, { windowed: 50 });

    await poll();

    expect(runner.run.mock.calls).toEqual(plain.runner.run.mock.calls);
  });

  it("rejects with BudgetSpent, records nothing and reads no readiness, when the windowed share runs out before the listings finish", async () => {
    const { fake, poll } = setup(
      { issues: [ISSUE], prs: [PR] },
      { windowed: 1 },
    );

    await expect(poll()).rejects.toEqual(new BudgetSpent("windowed", 1));
    expect(fake.record).not.toHaveBeenCalled();
    expect(readyEvents).not.toHaveBeenCalled();
    expect(writePollCursor).not.toHaveBeenCalled();
  });
});

describe("pollGithub: where the ready lap resumes (#2517)", () => {
  it("resumes the ready lap after the issue the cursor names", async () => {
    vi.mocked(readPollCursor).mockResolvedValue({ ready: 40 });
    const { fs, poll } = setup({}, {});

    await poll();

    expect(readPollCursor).toHaveBeenCalledWith(fs, PATH);
    expect(vi.mocked(readyEvents).mock.calls[0]?.[3]).toBe(40);
  });

  it("records the lap's issues, then keeps where it stopped in the cursor, and passes its warning on", async () => {
    vi.mocked(readyEvents).mockResolvedValue({
      events: [READY],
      resume: 7,
      warning: "the ready pass stopped",
    });
    const { fs, fake, poll } = setup({}, {});

    expect(await poll()).toEqual({
      ok: true,
      recorded: 1,
      events: [READY],
      warnings: ["the ready pass stopped"],
    });
    expect(writePollCursor).toHaveBeenCalledWith(fs, PATH, { ready: 7 });
    expect(fake.record.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(writePollCursor).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("clears the ready point once a lap finished", async () => {
    vi.mocked(readPollCursor).mockResolvedValue({ ready: 40 });
    const { fs, poll } = setup({}, {});

    await poll();

    expect(writePollCursor).toHaveBeenCalledWith(fs, PATH, {
      ready: undefined,
    });
  });

  it("leaves the cursor file alone when the ready point did not move", async () => {
    const { poll } = setup({}, {});

    await poll();

    expect(writePollCursor).not.toHaveBeenCalled();
  });

  it("passes any other failure of a listing on", async () => {
    const { runner, poll } = setup({}, {});
    runner.run.mockRejectedValue(new Error("boom"));

    await expect(poll()).rejects.toThrow("boom");
  });
});
