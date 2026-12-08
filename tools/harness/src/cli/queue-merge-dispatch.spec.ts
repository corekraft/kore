import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeContext } from "./command-support.js";
import { QueueError, rerunOf } from "./queue-error.js";
import { gh, listRows } from "./queue-gh.js";
import {
  dispatchFull,
  plannedHeadCurrent,
  type FullScope,
} from "./queue-merge-full.js";

vi.mock("./queue-gh.js", () => ({ gh: vi.fn(), listRows: vi.fn() }));
vi.mock("./queue-error.js", async () => {
  const actual = await vi.importActual<{ QueueError: typeof Error }>(
    "./queue-error.js",
  );
  return {
    QueueError: actual.QueueError,
    rerunOf: vi.fn((named: string | undefined) => `RERUN ${named ?? "bare"}`),
    short: vi.fn((sha: string) => `SHORT ${sha}`),
  };
});

const BRANCH = "issue-2940-full-before-approve";
const HEAD = "a".repeat(40);
const MOVED = "b".repeat(40);

const scope = (): FullScope => ({
  context: fakeContext().context,
  root: "/repo",
  repo: "o/r",
});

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

  it("names the repository in the rerun of a refusal on a named write", async () => {
    vi.mocked(gh).mockResolvedValue(pullAt(MOVED));
    expect(
      await dispatchFull({ ...scope(), named: "o/r" }, 3, HEAD),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining("RERUN o/r"),
    });
    expect(rerunOf).toHaveBeenCalledWith("o/r");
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

describe("plannedHeadCurrent", () => {
  it("passes when the pull request still sits at the planned head, and dispatches nothing", async () => {
    vi.mocked(gh).mockResolvedValue(pullAt(HEAD));
    expect(await plannedHeadCurrent(scope(), 3, HEAD)).toEqual({ ok: true });
    expect(vi.mocked(gh).mock.calls.map((call) => call[1])).toEqual([
      ["pr", "view", "3", "--repo", "o/r", "--json", "headRefName,headRefOid"],
    ]);
  });

  it("refuses, naming the rerun, when the pull request moved since the plan read it", async () => {
    vi.mocked(gh).mockResolvedValue(pullAt(MOVED));
    const result = await plannedHeadCurrent(
      { ...scope(), named: "o/r" },
      3,
      HEAD,
    );
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("moved"),
    });
    expect(result).toMatchObject({
      error: expect.stringContaining("RERUN o/r"),
    });
    expect(rerunOf).toHaveBeenCalledWith("o/r");
  });

  it("reports a failed pull request read as a failed write, naming gh's refusal", async () => {
    vi.mocked(gh).mockRejectedValue(new QueueError("gh pr view refused"));
    expect(await plannedHeadCurrent(scope(), 3, HEAD)).toEqual({
      ok: false,
      error: "gh pr view refused",
    });
  });
});
