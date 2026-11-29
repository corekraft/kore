import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeClock, fakeRunner } from "./ledger-support.js";
import { fromActions } from "./github-owner-actions.js";
import { BudgetSpent } from "./github-rate.js";
import { fromStretch } from "./github-runs.js";
import type { EventInput } from "./schema.js";
import { readWindowed } from "./github-windowed.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./github-gh.js", () => ({ DAY_MS: 86_400_000 }));
vi.mock("./github-owner-actions.js", () => ({ fromActions: vi.fn() }));
vi.mock("./github-runs.js", () => ({ fromStretch: vi.fn() }));

const REPO = "corekraft/kore";
const OWNER = "junners";
const NOW = "2026-02-15T00:00:00.000Z";

/** A recorded signal of `kind` at `occurredAt`. */
const known = (kind: string, occurredAt: string) => ({ kind, occurredAt });

/** The owner's comment, as fromActions returns it. */
const COMMENT: EventInput = {
  id: "github:owner.action:comment:5",
  source: "github",
  kind: "owner.action",
  occurredAt: "2026-02-14T00:00:00Z",
  number: 7,
};

/** One read at NOW over the recorded signals given, resuming at `resumeAt`; `since` when given. */
function read(
  signals = [known("ci.main", "2026-02-14T00:00:00Z")],
  resumeAt?: string,
  since?: string,
) {
  return readWindowed(
    {
      runner: fakeRunner(),
      clock: fakeClock(NOW),
      repo: REPO,
      owner: OWNER,
      ...(since === undefined ? {} : { since }),
    },
    signals,
    new Set(),
    resumeAt,
  );
}

/** The start and end of each stretch read, in order. */
const stretches = () =>
  vi.mocked(fromStretch).mock.calls.map(([, , s]) => [s.since, s.until]);

beforeEach(() => {
  vi.mocked(fromStretch).mockReset();
  vi.mocked(fromStretch).mockResolvedValue([]);
  vi.mocked(fromActions).mockReset();
  vi.mocked(fromActions).mockResolvedValue({ events: [], warnings: [] });
});

describe("readWindowed: where it starts", () => {
  it("starts a day before now when nothing is recorded, so the first poll never lists every run", async () => {
    await read([]);
    expect(stretches()).toEqual([["2026-02-14T00:00:00Z", undefined]]);
    expect(vi.mocked(fromActions).mock.calls[0]?.slice(1)).toEqual([
      REPO,
      OWNER,
      "2026-02-14T00:00:00Z",
    ]);
  });

  it("takes --since as given when nothing is recorded, even a later one", async () => {
    await read([], undefined, "2026-02-14T12:00:00Z");
    expect(vi.mocked(fromActions).mock.calls[0]?.[3]).toBe(
      "2026-02-14T12:00:00Z",
    );
  });

  it("starts a day before the latest recorded signal, as its full timestamp, ignoring other kinds", async () => {
    await read([
      known("ci.main", "2026-02-14T12:00:00.000Z"),
      known("issue.opened", "2026-03-01T00:00:00Z"),
    ]);
    expect(stretches()).toEqual([["2026-02-13T12:00:00Z", undefined]]);
  });

  it("uses --since when it reaches back further than that", async () => {
    await read(undefined, undefined, "2026-02-13T00:00:00Z");
    expect(vi.mocked(fromActions).mock.calls[0]?.[3]).toBe(
      "2026-02-13T00:00:00Z",
    );
  });
});

describe("readWindowed: the owner's actions", () => {
  it("returns the owner's actions after the runs and reverts, with no warnings when every listing reached the start", async () => {
    vi.mocked(fromStretch).mockResolvedValue([COMMENT]);
    vi.mocked(fromActions).mockResolvedValue({
      events: [COMMENT],
      warnings: [],
    });
    expect(await read()).toEqual({ events: [COMMENT, COMMENT], warnings: [] });
  });

  it("carries the warning of a capped owner listing", async () => {
    vi.mocked(fromActions).mockResolvedValue({
      events: [COMMENT],
      warnings: ["gh api issues/events reached back only to T"],
    });
    expect(await read()).toEqual({
      events: [COMMENT],
      warnings: ["gh api issues/events reached back only to T"],
    });
  });

  it("returns the message when the owner's actions cannot be read", async () => {
    vi.mocked(fromActions).mockResolvedValue("gh api issues/comments failed");
    expect(await read()).toBe("gh api issues/comments failed");
  });

  it("returns a run or commit listing's message first, as the poll did", async () => {
    vi.mocked(fromStretch).mockResolvedValue("gh api commits failed");
    vi.mocked(fromActions).mockResolvedValue("gh api issues/comments failed");
    expect(await read()).toBe("gh api commits failed");
  });

  it("keeps none of the owner's actions, and warns, when the windowed share runs out before they finish (#2517)", async () => {
    vi.mocked(fromActions).mockRejectedValue(new BudgetSpent("windowed", 50));
    expect(await read()).toEqual({
      events: [],
      warnings: [
        "The windowed share of the poll's gh request budget (50 calls) ran out before the owner-action listings finished, so none of them is recorded. The next poll reads them again.",
      ],
    });
  });

  it("passes any other failure on, since only a spent share is a planned stop", async () => {
    vi.mocked(fromActions).mockRejectedValue(new Error("boom"));
    await expect(read()).rejects.toThrow("boom");
  });
});
