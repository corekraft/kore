import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeClock,
  fakeFileSystem,
  fakeLedger,
  fakeRunner,
  recordsEverything,
} from "./ledger-support.js";
import {
  CI_RECORDS,
  MAX_RUN_PAGES,
  NIGHTLY_PATH,
  OWNER,
  REPO,
  RUN_PAGE,
  checkPage,
  defaultSignals,
  listedPaths,
  pathsAsked,
  run,
  runs,
  runsOf,
  signal,
} from "./github-signals-support.js";
import { json } from "./github-gh.js";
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

/** One poll over fakes, holding the given recorded events. */
function setup(known: ReturnType<typeof signal>[] = []) {
  const fake = fakeLedger();
  fake.list.mockResolvedValue({ events: known, skipped: 0 });
  recordsEverything(fake.record);
  const poll = () =>
    pollSignals({
      ledger: fake.ledger,
      runner: fakeRunner(),
      clock: fakeClock(),
      fs: fakeFileSystem(),
      repo: REPO,
      owner: OWNER,
    });
  return { fake, poll };
}

beforeEach(defaultSignals);

describe("pollSignals: CI runs, listed", () => {
  it("lists a workflow's runs in one page when they fit: check runs on main by push, nightly by schedule", async () => {
    const { poll } = setup();
    await poll();
    expect(listedPaths()).toEqual([checkPage(1), NIGHTLY_PATH]);
  });

  it("reads every page of a run listing longer than one page, so no run is missing", async () => {
    const { fake, poll } = setup();
    runs(runsOf(250));
    await poll();
    expect(listedPaths()).toEqual([
      checkPage(1),
      checkPage(2),
      checkPage(3),
      NIGHTLY_PATH,
    ]);
    expect(fake.record.mock.calls.map((c) => c[0].id)).toEqual(
      Array.from({ length: 250 }, (_, i) => `github:ci.main:${i + 1}`),
    );
  });

  it("drops a run with no conclusion yet", async () => {
    const { fake, poll } = setup();
    runs([run(7, "")]);
    await poll();
    expect(fake.record).not.toHaveBeenCalled();
  });

  it("refuses a run listing past the bound, naming the constant and how to narrow the window", async () => {
    const { fake, poll } = setup();
    runs(runsOf(MAX_RUN_PAGES * RUN_PAGE + 1));
    expect(await poll()).toEqual({
      ok: false,
      message:
        "The check.yml run listing has more than 1000 runs in this window, the most one poll reads (MAX_RUN_PAGES in github-signals.ts). GitHub lists no more than 1000 runs of a filtered listing; pass --since with a later time to narrow the window.",
    });
    expect(listedPaths()).toHaveLength(MAX_RUN_PAGES);
    expect(fake.record).not.toHaveBeenCalled();
  });

  it("refuses a listing whose total count is more than its pages hold, naming both counts", async () => {
    const { fake, poll } = setup();
    const listing = runsOf(2 * RUN_PAGE);
    vi.mocked(json).mockImplementation((_runner, _what, args) => {
      const query = new URLSearchParams(/\?(.*)$/.exec(args[1] ?? "")?.[1]);
      const page = Number(query.get("page"));
      return Promise.resolve({
        total_count: 2 * RUN_PAGE + 50,
        workflow_runs: listing.slice((page - 1) * RUN_PAGE, page * RUN_PAGE),
      });
    });
    expect(await poll()).toEqual({
      ok: false,
      message:
        "The check.yml run listing reports 250 runs in this window but its pages hold 200, so some may be missing. Pass --since with a later time to narrow the window.",
    });
    expect(fake.record).not.toHaveBeenCalled();
  });

  it("reads a window of exactly the bound's runs without refusing it", async () => {
    const { fake, poll } = setup();
    runs(runsOf(MAX_RUN_PAGES * RUN_PAGE));
    expect(await poll()).toMatchObject({
      ok: true,
      recorded: MAX_RUN_PAGES * RUN_PAGE,
    });
    expect(fake.record).toHaveBeenCalledTimes(MAX_RUN_PAGES * RUN_PAGE);
  });

  it("returns the message of a run listing that failed", async () => {
    const { poll } = setup();
    vi.mocked(json).mockResolvedValue("gh api runs failed");
    expect(await poll()).toEqual({ ok: false, message: "gh api runs failed" });
  });
});

describe("pollSignals: CI runs, judged", () => {
  it("records a passing run as success, and any other conclusion as failure", async () => {
    const { fake, poll } = setup();
    runs([run(7, "success"), run(8, "timed_out")]);
    await poll();
    expect(fake.record.mock.calls.map((c) => c[0])).toEqual(CI_RECORDS);
  });

  it("judges a re-run by its first attempt, so a failure re-run to success still counts", async () => {
    const { fake, poll } = setup();
    runs([run(9, "success", 2)], [], {
      conclusion: "failure",
      updated_at: "2026-02-10T11:00:00Z",
    });
    await poll();
    expect(pathsAsked("/attempts/")).toEqual([
      "repos/corekraft/kore/actions/runs/9/attempts/1",
    ]);
    expect(fake.record.mock.calls[0]?.[0]).toMatchObject({
      id: "github:ci.main:9",
      occurredAt: "2026-02-10T11:00:00Z",
      outcome: "failure",
    });
  });

  it("does not look at a run it already holds", async () => {
    const { fake, poll } = setup([
      signal("ci.main", "github:ci.main:7", "2026-02-10T12:00:00.000Z"),
    ]);
    runs([run(7, "success")]);
    await poll();
    expect(fake.record).not.toHaveBeenCalled();
  });

  it("returns the message when a first attempt cannot be read", async () => {
    const { poll } = setup();
    runs([run(9, "success", 2)], [], "gh api run attempt failed");
    expect(await poll()).toEqual({
      ok: false,
      message: "gh api run attempt failed",
    });
  });
});
