import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeContext } from "./command-support.js";
import { QueueError } from "./queue-error.js";
import { gh, listRows } from "./queue-gh.js";
import { dispatchFull, type FullScope } from "./queue-merge-full.js";

// The full dispatch step of `queue merge` (#2940): it dispatches full.yml's full job for a head the
// judge precheck is ready for, through the same dispatch the landing uses, and waits for nothing. Its
// reads and writes go through queue-gh (ADR 0098), so this spec replaces gh and listRows with fakes.
vi.mock("./queue-gh.js", () => ({ gh: vi.fn(), listRows: vi.fn() }));

const BRANCH = "issue-2940-full-before-approve";
const HEAD = "a".repeat(40);
const MOVED = "b".repeat(40);

const scope = (): FullScope => ({
  context: fakeContext().context,
  root: "/repo",
  repo: "o/r",
});

/** The PR's branch and head, as gh pr view returns them. */
const pullAt = (headRefOid: string) =>
  JSON.stringify({ headRefName: BRANCH, headRefOid });

beforeEach(() => {
  vi.resetAllMocks();
});

describe("dispatchFull", () => {
  it("dispatches full.yml from the branch at the planned head, and waits for no run", async () => {
    vi.mocked(gh).mockImplementation((_context, args) =>
      Promise.resolve(args[0] === "pr" ? pullAt(HEAD) : ""),
    );
    expect(await dispatchFull(scope(), 3, HEAD)).toEqual({ ok: true });
    expect(vi.mocked(gh).mock.calls.map((call) => call[1])).toEqual([
      ["pr", "view", "3", "--repo", "o/r", "--json", "headRefName,headRefOid"],
      ["workflow", "run", "full.yml", "--repo", "o/r", "--ref", BRANCH],
    ]);
    expect(listRows).not.toHaveBeenCalled();
  });

  it("refuses without dispatching when the pull request moved since the plan read it", async () => {
    vi.mocked(gh).mockResolvedValue(pullAt(MOVED));
    const result = await dispatchFull(scope(), 3, HEAD);
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ error: expect.stringContaining("moved") });
    const dispatched = vi
      .mocked(gh)
      .mock.calls.some((call) => call[1][0] === "workflow");
    expect(dispatched).toBe(false);
  });

  it("reports a refused dispatch as a failed write, naming gh's refusal", async () => {
    vi.mocked(gh).mockImplementation((_context, args) => {
      if (args[0] === "workflow") {
        return Promise.reject(new QueueError("gh workflow run refused"));
      }
      return Promise.resolve(pullAt(HEAD));
    });
    expect(await dispatchFull(scope(), 3, HEAD)).toEqual({
      ok: false,
      error: "gh workflow run refused",
    });
  });
});
