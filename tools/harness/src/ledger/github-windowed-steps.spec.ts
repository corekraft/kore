import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeClock, fakeRunner } from "./ledger-support.js";
import { fromActions } from "./github-owner-actions.js";
import { BudgetSpent } from "./github-rate.js";
import { fromStretch, type Stretch } from "./github-runs.js";
import type { EventInput } from "./schema.js";
import { readWindowed } from "./github-windowed.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./github-gh.js", () => ({ DAY_MS: 86_400_000 }));
vi.mock("./github-owner-actions.js", () => ({ fromActions: vi.fn() }));
vi.mock("./github-runs.js", () => ({ fromStretch: vi.fn() }));

const REPO = "corekraft/kore";
const NOW = "2026-02-15T00:00:00.000Z";
/** The latest recorded signal: the window starts a day before it, at 2026-02-09T00:00:00Z. */
const LATEST = { kind: "ci.main", occurredAt: "2026-02-10T00:00:00Z" };

/** The check run of day `day` of February, an hour into it. */
const runOn = (day: number): EventInput => ({
  id: `github:ci.main:${day}`,
  source: "github",
  kind: "ci.main",
  occurredAt: `2026-02-${String(day).padStart(2, "0")}T01:00:00Z`,
  outcome: "success",
});

/**
 * GitHub's runs: one a day on each of the days given. Each stretch costs one call of the windowed
 * share, which holds `calls`; the next is refused with BudgetSpent, as the share's runner refuses
 * it. The owner's actions cost one call too.
 */
function backlog(days: number[], calls = Infinity) {
  let left = calls;
  const charge = () => {
    if (left === 0) {
      throw new BudgetSpent("windowed", calls);
    }
    left -= 1;
  };
  vi.mocked(fromStretch).mockImplementation(
    async (_runner, _repo, s: Stretch) => {
      charge();
      const from = Date.parse(s.since ?? "");
      const to = s.until === undefined ? Infinity : Date.parse(s.until);
      return days
        .map(runOn)
        .filter(
          (e) =>
            Date.parse(e.occurredAt) >= from && Date.parse(e.occurredAt) <= to,
        );
    },
  );
  vi.mocked(fromActions).mockImplementation(async () => {
    charge();
    return { events: [], warnings: [] };
  });
}

/** One read at NOW over the latest recorded signal, resuming at the cursor's points; `since` when given. */
const read = (
  resumeAt?: string,
  since?: string,
  latest = LATEST,
  actions?: string,
) =>
  readWindowed(
    {
      runner: fakeRunner(),
      clock: fakeClock(NOW),
      repo: REPO,
      owner: "junners",
      ...(since === undefined ? {} : { since }),
    },
    [latest],
    new Set(),
    {
      ...(resumeAt === undefined ? {} : { signals: resumeAt }),
      ...(actions === undefined ? {} : { actions }),
    },
  );

/** The start and end of each stretch read, in order. */
const stretches = () =>
  vi.mocked(fromStretch).mock.calls.map(([, , s]) => [s.since, s.until]);

beforeEach(() => {
  vi.mocked(fromStretch).mockReset();
  vi.mocked(fromActions).mockReset();
  backlog([]);
});

describe("readWindowed: a long window caught up a day at a time (#2517)", () => {
  it("reads a window of two days or less in one stretch with no upper bound, as before", async () => {
    await read("2026-02-13T00:00:00Z");
    expect(stretches()).toEqual([["2026-02-13T00:00:00Z", undefined]]);
  });

  it("reads a longer window a closed day at a time, oldest first, then the last two days with no upper bound", async () => {
    expect(await read()).toEqual({ events: [], warnings: [] });
    expect(stretches()).toEqual([
      ["2026-02-09T00:00:00Z", "2026-02-10T00:00:00Z"],
      ["2026-02-10T00:00:00Z", "2026-02-11T00:00:00Z"],
      ["2026-02-11T00:00:00Z", "2026-02-12T00:00:00Z"],
      ["2026-02-12T00:00:00Z", "2026-02-13T00:00:00Z"],
      ["2026-02-13T00:00:00Z", undefined],
    ]);
  });

  it("stops when the windowed share runs out, keeps the days it finished, and names the first day it did not read", async () => {
    backlog([9, 10, 11, 12, 13, 14], 2);
    expect(await read()).toEqual({
      events: [runOn(9), runOn(10)],
      through: "2026-02-11T00:00:00Z",
      actionsFrom: "2026-02-09T00:00:00Z",
      warnings: [
        "The windowed share of the poll's gh request budget (2 calls) ran out while reading the check.yml and nightly.yml runs and the main commits from 2026-02-11T00:00:00Z. What came before is recorded; the next poll resumes there, a day at a time.",
        "The windowed share of the poll's gh request budget (2 calls) ran out before the owner-action listings finished, so none of them is recorded. The next poll reads them again from 2026-02-09T00:00:00Z.",
      ],
    });
  });

  it("resumes at the cursor's point, while the owner's actions keep the window start", async () => {
    await read("2026-02-12T00:00:00Z");
    expect(stretches()[0]).toEqual([
      "2026-02-12T00:00:00Z",
      "2026-02-13T00:00:00Z",
    ]);
    expect(vi.mocked(fromActions).mock.calls[0]?.[3]).toBe(
      "2026-02-09T00:00:00Z",
    );
  });

  it("reaches back past the cursor's point to a --since given earlier", async () => {
    await read("2026-02-12T00:00:00Z", "2026-02-11T00:00:00Z");
    expect(stretches()[0]).toEqual([
      "2026-02-11T00:00:00Z",
      "2026-02-12T00:00:00Z",
    ]);
  });

  it("covers a backlog larger than one share in two polls, with no gap and no duplicates", async () => {
    // Three calls of the share: three days in the first poll, two stretches and the owner in the second.
    backlog([9, 10, 11, 12, 13, 14], 3);
    const first = await read();
    if (typeof first === "string") {
      throw new Error(first);
    }
    backlog([9, 10, 11, 12, 13, 14], 3);
    const second = await read(first.through);
    if (typeof second === "string") {
      throw new Error(second);
    }

    expect(first.through).toBe("2026-02-12T00:00:00Z");
    expect([...first.events, ...second.events]).toEqual(
      [9, 10, 11, 12, 13, 14].map(runOn),
    );
    expect(second).not.toHaveProperty("through");
  });
});

describe("readWindowed: the owner's actions across a catch-up (#2517)", () => {
  it("loses no owner action when the first of two polls spends its share on runs that move the window on", async () => {
    // The owner commented on the 9th; the runs of days 9 to 11 use up the first poll's share.
    const comment: EventInput = {
      id: "github:owner.action:comment:9",
      source: "github",
      kind: "owner.action",
      occurredAt: "2026-02-09T12:00:00Z",
      number: 7,
    };
    backlog([9, 10, 11, 12, 13, 14], 3);
    const first = await read();
    if (typeof first === "string") {
      throw new Error(first);
    }
    // The second poll sees the runs recorded, so its window starts a day before the 11th's run.
    backlog([9, 10, 11, 12, 13, 14], 3);
    vi.mocked(fromActions).mockImplementation(async (_r, _repo, _o, since) => ({
      events:
        Date.parse(since ?? "") <= Date.parse(comment.occurredAt)
          ? [comment]
          : [],
      warnings: [],
    }));
    const second = await read(
      first.through,
      undefined,
      runOn(11),
      first.actionsFrom,
    );
    if (typeof second === "string") {
      throw new Error(second);
    }

    expect(first.events).not.toContainEqual(comment);
    expect(vi.mocked(fromActions).mock.calls.at(-1)?.[3]).toBe(
      "2026-02-09T00:00:00Z",
    );
    expect(second.events).toContainEqual(comment);
    expect(second).not.toHaveProperty("actionsFrom");
  });
});

describe("readWindowed: a stretch that fails", () => {
  it("returns a stretch's message, so the poll fails with its cause", async () => {
    vi.mocked(fromStretch).mockResolvedValue("gh api commits failed");
    expect(await read()).toBe("gh api commits failed");
  });

  it("passes any other failure of a stretch on", async () => {
    vi.mocked(fromStretch).mockRejectedValue(new Error("boom"));
    await expect(read()).rejects.toThrow("boom");
  });
});
