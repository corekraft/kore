import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeRunner } from "./ledger-support.js";
import {
  CI_RECORDS,
  MAX_RUN_PAGES,
  NIGHTLY_PATH,
  REPO,
  RUN_PAGE,
  SINCE,
  checkPage,
  defaultRuns,
  listedPaths,
  pathsAsked,
  run,
  runs,
  runsOf,
} from "./github-runs-support.js";
import { json } from "./github-gh.js";
import { fromStretch } from "./github-runs.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./github-gh.js", () => ({
  asRecord: vi.fn(),
  count: vi.fn(),
  json: vi.fn(),
  pages: vi.fn(),
  when: vi.fn(),
}));

/** The runs and reverts of the stretch from SINCE to now, holding the run ids given. */
const read = (have: string[] = []) =>
  fromStretch(fakeRunner(), REPO, { have: new Set(have), since: SINCE });

/** The ids a stretch returned, or its message. */
const ids = async (have: string[] = []) => {
  const got = await read(have);
  return typeof got === "string" ? got : got.map((e) => e.id);
};

beforeEach(defaultRuns);

describe("fromStretch: CI runs, listed", () => {
  it("lists a workflow's runs in one page when they fit: check runs on main by push, nightly by schedule", async () => {
    await read();
    expect(listedPaths()).toEqual([checkPage(1), NIGHTLY_PATH]);
  });

  it("reads every page of a run listing longer than one page, so no run is missing", async () => {
    runs(runsOf(250));
    expect(await ids()).toEqual(
      Array.from({ length: 250 }, (_, i) => `github:ci.main:${i + 1}`),
    );
    expect(listedPaths()).toEqual([
      checkPage(1),
      checkPage(2),
      checkPage(3),
      NIGHTLY_PATH,
    ]);
  });

  it("drops a run with no conclusion yet", async () => {
    runs([run(7, "")]);
    expect(await read()).toEqual([]);
  });

  it("refuses a run listing past the bound, naming the constant and how to narrow the window", async () => {
    runs(runsOf(MAX_RUN_PAGES * RUN_PAGE + 1));
    expect(await read()).toBe(
      "The check.yml run listing has more than 1000 runs in this window, the most one poll reads (MAX_RUN_PAGES in github-runs.ts). GitHub lists no more than 1000 runs of a filtered listing; pass --since with a later time to narrow the window.",
    );
    expect(listedPaths()).toHaveLength(MAX_RUN_PAGES);
  });

  it("refuses a listing whose total count is more than its pages hold, naming both counts", async () => {
    const listing = runsOf(2 * RUN_PAGE);
    vi.mocked(json).mockImplementation((_runner, _what, args) => {
      const query = new URLSearchParams(/\?(.*)$/.exec(args[1] ?? "")?.[1]);
      const page = Number(query.get("page"));
      return Promise.resolve({
        total_count: 2 * RUN_PAGE + 50,
        workflow_runs: listing.slice((page - 1) * RUN_PAGE, page * RUN_PAGE),
      });
    });
    expect(await read()).toBe(
      "The check.yml run listing reports 250 runs in this window but its pages hold 200, so some may be missing. Pass --since with a later time to narrow the window.",
    );
  });

  it("reads a window of exactly the bound's runs without refusing it", async () => {
    runs(runsOf(MAX_RUN_PAGES * RUN_PAGE));
    expect(await read()).toHaveLength(MAX_RUN_PAGES * RUN_PAGE);
  });

  it("returns the message of a run listing that failed", async () => {
    vi.mocked(json).mockResolvedValue("gh api runs failed");
    expect(await read()).toBe("gh api runs failed");
  });

  it("bounds a closed day of a catch-up at both ends (#2517)", async () => {
    await fromStretch(fakeRunner(), REPO, {
      have: new Set(),
      since: "2026-02-09T00:00:00Z",
      until: "2026-02-10T00:00:00Z",
    });
    expect(
      listedPaths().map((p) =>
        new URLSearchParams(p.split("?")[1]).get("created"),
      ),
    ).toEqual([
      "2026-02-09T00:00:00Z..2026-02-10T00:00:00Z",
      "2026-02-09T00:00:00Z..2026-02-10T00:00:00Z",
    ]);
  });
});

describe("fromStretch: CI runs, judged", () => {
  it("returns a passing run as success, and any other conclusion as failure", async () => {
    runs([run(7, "success"), run(8, "timed_out")]);
    expect(await read()).toEqual(CI_RECORDS);
  });

  it("judges a re-run by its first attempt, so a failure re-run to success still counts", async () => {
    runs([run(9, "success", 2)], [], {
      conclusion: "failure",
      updated_at: "2026-02-10T11:00:00Z",
    });
    const got = await read();
    expect(pathsAsked("/attempts/")).toEqual([
      "repos/corekraft/kore/actions/runs/9/attempts/1",
    ]);
    expect(Array.isArray(got) && got[0]).toMatchObject({
      id: "github:ci.main:9",
      occurredAt: "2026-02-10T11:00:00Z",
      outcome: "failure",
    });
  });

  it("does not look at a run the ledger already holds", async () => {
    runs([run(7, "success", 2)]);
    expect(await read(["github:ci.main:7"])).toEqual([]);
    expect(pathsAsked("/attempts/")).toEqual([]);
  });

  it("returns the message when a first attempt cannot be read", async () => {
    runs([run(9, "success", 2)], [], "gh api run attempt failed");
    expect(await read()).toBe("gh api run attempt failed");
  });
});
