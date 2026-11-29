import { beforeEach, describe, expect, it, vi } from "vitest";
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
  REVERT_COMMITS,
  T,
  checkPage,
  defaultSignals,
  listedPaths,
  run,
  runs,
  signal,
} from "./github-signals-support.js";
import { json, pages } from "./github-gh.js";
import { fromActions } from "./github-owner-actions.js";
import { acquire } from "./poll-lock.js";
import { pollSignals } from "./github-signals.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./github-gh.js", () => ({
  DAY_MS: 86_400_000,
  asRecord: vi.fn(),
  count: vi.fn(),
  json: vi.fn(),
  pages: vi.fn(),
  when: vi.fn(),
}));
vi.mock("./github-owner-actions.js", () => ({ fromActions: vi.fn() }));
vi.mock("./github-overturns.js", () => ({
  decisionIssues: vi.fn(),
  fromOverturns: vi.fn(),
}));
vi.mock("./poll-lock.js", () => ({ acquire: vi.fn() }));

/** One poll over fakes, holding the given recorded events; `since` only when the test gives one. */
function setup(known: ReturnType<typeof signal>[] = [], since?: string) {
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
      ...(since === undefined ? {} : { since }),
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
    expect(vi.mocked(json)).not.toHaveBeenCalled();
    expect(vi.mocked(pages)).not.toHaveBeenCalled();
  });

  it("releases the lock after a listing fails", async () => {
    const { poll } = setup();
    const held = heldLock();
    vi.mocked(acquire).mockResolvedValue(held);
    vi.mocked(pages).mockResolvedValue("gh api commits failed");
    await poll();
    expect(held.release).toHaveBeenCalledTimes(1);
  });
});

describe("pollSignals: where it starts", () => {
  it("starts a day before now when nothing is recorded, so the first poll never lists every run", async () => {
    const { runner, poll } = setup();
    await poll();
    expect(listedPaths()[0]).toBe(checkPage(1));
    expect(vi.mocked(fromActions).mock.calls).toEqual([
      [runner, REPO, OWNER, "2026-01-01T03:00:00Z"],
    ]);
  });

  it("takes --since as given when nothing is recorded, even a later one", async () => {
    const { poll } = setup([], "2026-01-02T00:00:00Z");
    await poll();
    expect(vi.mocked(fromActions).mock.calls[0]?.[3]).toBe(
      "2026-01-02T00:00:00Z",
    );
  });

  it("starts a day before the latest recorded signal, ignoring other kinds", async () => {
    const { poll } = setup([
      signal("ci.main", "github:ci.main:1", "2026-02-10T12:00:00.000Z"),
      signal("issue.opened", "github:issue.opened:2", "2026-03-01T00:00:00Z"),
    ]);
    await poll();
    expect(vi.mocked(pages).mock.calls[0]?.[3]).toBe("2026-02-09T12:00:00Z");
  });

  it("passes the window start to the created filter as its full timestamp, not its date", async () => {
    const { poll } = setup([
      signal("ci.main", "github:ci.main:1", "2026-02-10T12:00:00.000Z"),
    ]);
    await poll();
    expect(listedPaths()[0]).toBe(
      "repos/corekraft/kore/actions/workflows/check.yml/runs?per_page=100&page=1&status=completed&event=push&branch=main&created=%3E%3D2026-02-09T12%3A00%3A00Z",
    );
  });

  it("uses --since when it reaches back further than that", async () => {
    const { poll } = setup(
      [signal("ci.main", "github:ci.main:1", `${T}.000Z`)],
      "2026-01-01T00:00:00Z",
    );
    await poll();
    expect(vi.mocked(fromActions).mock.calls[0]?.[3]).toBe(
      "2026-01-01T00:00:00Z",
    );
  });
});

describe("pollSignals: reverts on main", () => {
  it("records a commit that reverts another, by its subject or its body", async () => {
    const { fake, poll } = setup();
    vi.mocked(pages).mockResolvedValue(REVERT_COMMITS);
    await poll();
    expect(vi.mocked(pages).mock.calls[0]?.[2]).toBe(
      "repos/corekraft/kore/commits?sha=main&since=2026-01-01T03:00:00Z",
    );
    expect(fake.record.mock.calls.map((c) => c[0].id)).toEqual([
      "github:main.revert:abc1234",
      "github:main.revert:def5678",
    ]);
  });

  it("catches up an 8-day window of 450 commits: it asks GitHub for the commits since the window start and records every revert in it", async () => {
    const { fake, poll } = setup([
      signal("ci.main", "github:ci.main:1", "2026-11-22T07:40:08.000Z"),
    ]);
    const reverts = ["a000001", "a000150", "a000300", "a000449"];
    const commits = Array.from({ length: 450 }, (_, i) => {
      const sha = `a${String(i).padStart(6, "0")}`;
      return {
        sha,
        commit: {
          message: reverts.includes(sha) ? 'Revert "x"' : "feat: y",
          committer: {
            date: new Date(Date.parse("2026-11-29T00:00:00Z") - i * 1_500_000)
              .toISOString()
              .replace(".000Z", "Z"),
          },
        },
      };
    });
    vi.mocked(pages).mockResolvedValue(commits);
    await poll();
    expect(vi.mocked(pages).mock.calls[0]?.slice(1)).toEqual([
      "api commits",
      "repos/corekraft/kore/commits?sha=main&since=2026-11-21T07:40:08Z",
      "2026-11-21T07:40:08Z",
    ]);
    expect(
      fake.record.mock.calls
        .map((c) => String(c[0].id))
        .sort((a, b) => a.localeCompare(b)),
    ).toEqual(reverts.map((sha) => `github:main.revert:${sha}`));
  });

  it("ignores a commit whose id is not hex, or that has no time", async () => {
    const { fake, poll } = setup();
    vi.mocked(pages).mockResolvedValue([
      {
        sha: "XYZ1234",
        commit: { message: 'Revert "x"', committer: { date: T } },
      },
      { sha: "abc1234", commit: { message: 'Revert "x"', committer: {} } },
    ]);
    await poll();
    expect(fake.record).not.toHaveBeenCalled();
  });

  it("returns the message of a commit listing that failed", async () => {
    const { poll } = setup();
    vi.mocked(pages).mockResolvedValue("gh api commits failed");
    expect(await poll()).toEqual({
      ok: false,
      message: "gh api commits failed",
    });
  });
});

describe("pollSignals: the owner's actions", () => {
  it("records the owner's actions that GitHub reports", async () => {
    const { fake, poll } = setup();
    vi.mocked(fromActions).mockResolvedValue({
      events: OWNER_ACTIONS.slice(0, 1),
      warnings: [],
    });
    await poll();
    expect(fake.record.mock.calls.map((c) => c[0].kind)).toEqual([
      "owner.action",
    ]);
  });

  it("records what a capped owner listing read and succeeds, carrying its warning", async () => {
    const { fake, poll } = setup();
    vi.mocked(fromActions).mockResolvedValue({
      events: OWNER_ACTIONS,
      warnings: ["gh api issues/events reached back only to T"],
    });
    expect(await poll()).toEqual({
      ok: true,
      recorded: 2,
      events: OWNER_ACTIONS,
      warnings: ["gh api issues/events reached back only to T"],
    });
    expect(fake.record.mock.calls.map((c) => c[0].id)).toEqual([
      "github:owner.action:comment:5",
      "github:owner.action:review:6",
    ]);
  });

  it("carries no warnings when every listing reached the window start", async () => {
    const { poll } = setup();
    vi.mocked(fromActions).mockResolvedValue({
      events: OWNER_ACTIONS,
      warnings: [],
    });
    expect(await poll()).toEqual({
      ok: true,
      recorded: 2,
      events: OWNER_ACTIONS,
    });
  });

  it("returns the message when the owner's actions cannot be read, and records nothing", async () => {
    const { fake, poll } = setup();
    vi.mocked(fromActions).mockResolvedValue("gh api issues/comments failed");
    expect(await poll()).toEqual({
      ok: false,
      message: "gh api issues/comments failed",
    });
    expect(fake.record).not.toHaveBeenCalled();
  });
});

describe("pollSignals: recording", () => {
  it("records in time order, skipping what the ledger holds", async () => {
    const { fake, poll } = setup([
      signal("owner.action", "github:owner.action:comment:5", `${T}.000Z`),
    ]);
    vi.mocked(fromActions).mockResolvedValue({
      events: OWNER_ACTIONS,
      warnings: [],
    });
    runs([{ ...run(3, "success"), updated_at: "2026-02-09T00:00:00Z" }]);
    const result = await poll();
    expect(result).toMatchObject({ ok: true, recorded: 2 });
    expect(fake.record.mock.calls.map((c) => c[0].id)).toEqual([
      "github:ci.main:3",
      "github:owner.action:review:6",
    ]);
  });

  it("stops at the first record the ledger refuses, and returns its message", async () => {
    const { fake, poll } = setup();
    runs([run(7, "success")]);
    fake.record.mockResolvedValue({ ok: false, field: "kind", message: "no" });
    expect(await poll()).toEqual({ ok: false, message: "no" });
    expect(fake.record).toHaveBeenCalledTimes(1);
  });
});
