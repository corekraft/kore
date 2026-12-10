import { beforeEach, describe, expect, it, vi } from "vitest";
import { liveRunCheck } from "./live-run-check.js";
import { LIVE_RUN_UNVERIFIED, withLiveRun } from "./live-run.js";

vi.mock("./live-run-check.js", () => ({ liveRunCheck: vi.fn() }));

const REPO = "corekraft/kore";
const PR = 4300;
const HEAD = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
const LINK = `https://github.com/${REPO}/pull/${PR}#issuecomment-9001`;
const API = vi.fn(async (_args: readonly string[]) => "{}");

const passing = { result: "pass" as const, detail: LINK };
const failing = { result: "fail" as const, detail: "no live run comment" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(liveRunCheck).mockResolvedValue(passing);
});

describe("withLiveRun leaves a report alone when it has no no-flag declaration", () => {
  it("returns the same report with no check and no read", async () => {
    const report = { pr: PR, head: HEAD, ok: true, unverified: ["scan"] };
    const result = await withLiveRun(API, REPO, { liveRun: LINK }, report);
    expect(result).toBe(report);
    expect(result).not.toHaveProperty("liveRun");
    expect(liveRunCheck).not.toHaveBeenCalled();
    expect(API).not.toHaveBeenCalled();
  });
});

describe("withLiveRun marks a no-flag report with the result of its live run check", () => {
  const declared = { noFlag: "no flag fits", liveRun: LINK };

  it("hands the report's pull request, head and link to the check", async () => {
    await withLiveRun(API, REPO, declared, { pr: PR, head: HEAD, ok: true });
    expect(liveRunCheck).toHaveBeenCalledWith({
      api: API,
      repo: REPO,
      pr: PR,
      head: HEAD,
      link: LINK,
    });
  });

  it("passes a no-flag report whose check passes, with the check and the unverified note", async () => {
    const result = await withLiveRun(API, REPO, declared, {
      pr: PR,
      head: HEAD,
      ok: true,
    });
    expect(result).toEqual({
      pr: PR,
      head: HEAD,
      ok: true,
      liveRun: passing,
      unverified: [LIVE_RUN_UNVERIFIED],
    });
  });

  it("leaves ok as the report had it when the check fails, so the checklist mode decides the verdict", async () => {
    vi.mocked(liveRunCheck).mockResolvedValue(failing);
    const result = await withLiveRun(API, REPO, declared, {
      pr: PR,
      head: HEAD,
      ok: true,
    });
    expect(result.ok).toBe(true);
    expect(result.liveRun).toEqual(failing);
  });

  it("passes no link to the check when the declaration names none", async () => {
    vi.mocked(liveRunCheck).mockResolvedValue(failing);
    const result = await withLiveRun(
      API,
      REPO,
      { noFlag: "no flag fits" },
      { pr: PR, head: HEAD, ok: true },
    );
    expect(liveRunCheck).toHaveBeenCalledWith(
      expect.objectContaining({ link: undefined }),
    );
    expect(result.liveRun).toEqual(failing);
  });

  it("keeps ok false when the report was already not ok, even with a passing check", async () => {
    const result = await withLiveRun(API, REPO, declared, {
      pr: PR,
      head: HEAD,
      ok: false,
    });
    expect(result.ok).toBe(false);
    expect(result.liveRun?.result).toBe("pass");
  });

  it("checks an empty head when the report names none", async () => {
    await withLiveRun(API, REPO, declared, { pr: PR, ok: true });
    expect(liveRunCheck).toHaveBeenCalledWith(
      expect.objectContaining({ head: "" }),
    );
  });
});

describe("withLiveRun records a live run on an empty target as unverified", () => {
  const declared = { noFlag: "no flag fits", liveRun: LINK };

  it("adds the live run on an empty target to the end of an existing unverified list", async () => {
    const result = await withLiveRun(API, REPO, declared, {
      pr: PR,
      head: HEAD,
      ok: true,
      unverified: ["scan"],
    });
    expect(result.unverified).toEqual(["scan", LIVE_RUN_UNVERIFIED]);
  });

  it("names the live run on an empty target as unverified", () => {
    expect(LIVE_RUN_UNVERIFIED).toBe(
      "live run on an empty target: the precheck reads the link, the pull request and the head commit, not whether the run passed",
    );
  });
});
