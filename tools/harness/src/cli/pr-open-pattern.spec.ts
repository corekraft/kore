import { beforeEach, describe, expect, it, vi } from "vitest";
import { patternCheckOf } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { upstreamGateMode } from "./judge-modes.js";
import { checkPattern, refusalOf, reportOf } from "./pr-open-pattern.js";

vi.mock("../judge/index.js", () => ({
  patternCheckOf: vi.fn(),
}));
vi.mock("./judge-modes.js", () => ({
  upstreamGateMode: vi.fn(),
}));

const runner = { run: vi.fn() };
const env = { KORE_ROLE: "writer" };
const context = {
  deps: { runner, env },
} as unknown as CommandContext;

beforeEach(() => {
  vi.mocked(patternCheckOf).mockReset();
  vi.mocked(patternCheckOf).mockResolvedValue({ status: "passes" });
  vi.mocked(upstreamGateMode).mockReset();
  vi.mocked(upstreamGateMode).mockResolvedValue("enforce");
});

describe("checkPattern hands the judge's check the runner, the environment and the diff's root and repository", () => {
  it("passes the declared pattern with the runner, environment, root and repository", async () => {
    await checkPattern(context, "/repo", "corekraft/kore", "dark-launched", "");
    expect(patternCheckOf).toHaveBeenCalledWith({
      runner,
      env,
      root: "/repo",
      repo: "corekraft/kore",
      pattern: "dark-launched",
      upstreamGate: "audit",
      body: "",
    });
  });

  it("returns the judge's answer unchanged", async () => {
    vi.mocked(patternCheckOf).mockResolvedValue({
      status: "fails",
      reason: "feature-flagged, but the diff adds no flag",
    });
    expect(
      await checkPattern(
        context,
        "/repo",
        "corekraft/kore",
        "feature-flagged",
        "",
      ),
    ).toStrictEqual({
      status: "fails",
      reason: "feature-flagged, but the diff adds no flag",
    });
  });
});

describe("checkPattern hands the PR body to the judge's check, so a staged-release body is read", () => {
  it("passes the body the author wrote with the staged-release declaration", async () => {
    const body = "Prod render: byte-identical\nRevert: x";
    await checkPattern(
      context,
      "/repo",
      "corekraft/kore",
      "staged-release",
      body,
    );
    expect(patternCheckOf).toHaveBeenCalledWith(
      expect.objectContaining({ pattern: "staged-release", body }),
    );
  });
});

describe("checkPattern reads the upstream-gate mode only for a feature-flagged declaration", () => {
  it("passes the inventory's mode to the judge for a feature-flagged declaration", async () => {
    await checkPattern(
      context,
      "/repo",
      "corekraft/kore",
      "feature-flagged",
      "",
    );
    expect(upstreamGateMode).toHaveBeenCalledWith(context);
    expect(patternCheckOf).toHaveBeenCalledWith(
      expect.objectContaining({ upstreamGate: "enforce" }),
    );
  });

  it("reads no guardrail inventory for any other declaration", async () => {
    await checkPattern(
      context,
      "/repo",
      "corekraft/kore",
      "branch-by-abstraction",
      "",
    );
    expect(upstreamGateMode).not.toHaveBeenCalled();
  });
});

describe("refusalOf refuses a failing check with the reason the judge's precheck prints", () => {
  it("names the mismatch as pattern mismatch, with a fix and the command to rerun", () => {
    const refusal = refusalOf({
      status: "fails",
      reason: "feature-flagged, but the diff adds no flag that is off",
    });
    expect(refusal).toContain(
      "pattern mismatch: feature-flagged, but the diff adds no flag that is off.",
    );
    expect(refusal).toContain("Fix the diff");
    expect(refusal).toContain("rerun `harness pr open`");
  });

  it("refuses nothing for a passing or an unchecked diff", () => {
    expect(refusalOf({ status: "passes" })).toBeUndefined();
    expect(refusalOf({ status: "unchecked" })).toBeUndefined();
  });
});

describe("reportOf says what the pattern check found, for a dry run", () => {
  it("says a passing diff passes its declared pattern", () => {
    expect(reportOf({ status: "passes" }, "feature-flagged")).toBe(
      "pattern check: the diff passes feature-flagged\n",
    );
  });

  it("says an unchecked declaration is left to the judge's precheck", () => {
    expect(reportOf({ status: "unchecked" }, "no-behaviour-change")).toBe(
      "pattern check: not run for no-behaviour-change; the judge's precheck decides it\n",
    );
  });
});
