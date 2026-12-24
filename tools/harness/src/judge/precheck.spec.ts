import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherExpandStep,
  gatherGuardrailChanges,
  hostnameClaims,
  lengthAudit,
  type Checks,
  type PrView,
} from "./checks.js";
import { parseDeclaration, type Declaration } from "./declaration.js";
import type { ChangedFile } from "./diff.js";
import { JudgeError } from "./errors.js";
import { hintsFor, type Hints } from "./hints.js";
import { flagSources } from "./manifest-source.js";
import { precheck } from "./precheck.js";
import { gatheredOf } from "./precheck-checks.js";
import { invalidReport } from "./precheck-report.js";
import { fakeDeps, NO_CLAIMS } from "./precheck-support.js";
import { readPr } from "./pr-read.js";
import type { Api } from "./manifest-source.js";
import { assess } from "./verdict.js";

vi.mock("./trusted-comments.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./trusted-comments.js")>()),
  trustOf: vi.fn(),
}));
vi.mock("./live-run.js", () => ({
  attachLiveRun: async (...[, , , report]: unknown[]) => report,
}));
vi.mock("./checks.js");
vi.mock("./declaration.js");
vi.mock("./hints.js");
vi.mock("./manifest-source.js");
vi.mock("./release-evidence.js");
vi.mock("./precheck-checks.js");
vi.mock("./precheck-report.js");
vi.mock("./pr-read.js");
vi.mock("./verdict.js");

const ROOT = "/repo";
const REPO = "corekraft/kore";
const BASE = "base0000";
const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const REVIEWERS = ["reviewer-bot"];
const API = vi.fn<Api>();

const PR_VIEW: PrView = {
  baseSha: BASE,
  body: "Safety pattern: feature-flagged",
  comments: [],
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
};
const PASSING: Checks = {
  ci: { result: "pass" },
  scan: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "pass" },
};
const HINTS: Hints = { flags: [], flagPresentAndOff: true };
const LIGHT_OFF = {
  light: false,
  lightReasons: [
    "The `light-path` flag is off, so this pull request takes the full path.",
  ],
};
const FILES: ChangedFile[] = [];
const DECLARED: Declaration = {
  ok: true,
  pattern: "feature-flagged",
  idea: "#10",
  expandStep: undefined,
};

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});
const run = () => precheck(context(), ROOT, REPO, 42, REVIEWERS);
const gathered = (base: Checks = PASSING) => ({
  api: API,
  files: FILES,
  base,
  ...LIGHT_OFF,
});

function ready(): void {
  vi.mocked(readPr).mockResolvedValue(PR_VIEW);
  vi.mocked(parseDeclaration).mockReturnValue(DECLARED);
  vi.mocked(flagSources).mockResolvedValue({ overlays: [], constants: [] });
  vi.mocked(hintsFor).mockReturnValue(HINTS);
  vi.mocked(gatheredOf).mockResolvedValue(gathered());
  vi.mocked(lengthAudit).mockResolvedValue([]);
  vi.mocked(castAudit).mockReturnValue([]);
  vi.mocked(closingAudit).mockReturnValue([]);
  vi.mocked(assess).mockReturnValue({
    patternMatches: true,
    clusterFacing: false,
    unverified: [],
  });
  vi.mocked(hostnameClaims).mockResolvedValue(NO_CLAIMS);
}

describe("precheck stops at a PR whose declaration is invalid", () => {
  it("reports not ready from the declaration alone, reading no diff and no check", async () => {
    ready();
    const REFUSED = { pr: 42, ok: false };
    vi.mocked(invalidReport).mockReturnValue(REFUSED as never);
    vi.mocked(parseDeclaration).mockReturnValue({
      ok: false,
      reason: "The PR declares no safety pattern.",
    });
    expect(await run()).toBe(REFUSED);
    expect(invalidReport).toHaveBeenCalledWith(
      42,
      REVIEWERS,
      "The PR declares no safety pattern.",
    );
    expect(gatheredOf).not.toHaveBeenCalled();
    expect(assess).not.toHaveBeenCalled();
  });
});

describe("precheck is ready only when the pattern matches and every check passes", () => {
  it("is ready, with the head, idea and hints, when the pattern matches and every check passes", async () => {
    ready();
    expect(await run()).toEqual({
      pr: 42,
      head: HEAD,
      reviewers: REVIEWERS,
      ok: true,
      pattern: "feature-flagged",
      idea: "#10",
      declaration: { ok: true },
      checks: PASSING,
      hints: { ...HINTS, upstreamMode: "audit" },
      patternMatches: true,
      clusterFacing: false,
      unverified: [],
      light: false,
      lightReasons: LIGHT_OFF.lightReasons,
    });
  });

  it("is not ready when a check fails, even though the pattern matches", async () => {
    ready();
    vi.mocked(gatheredOf).mockResolvedValue(
      gathered({
        ...PASSING,
        scan: { result: "fail", detail: "scan: FAILURE" },
      }),
    );
    expect((await run()).ok).toBe(false);
  });

  it("is not ready when the diff contradicts the declared pattern, and carries the mismatch", async () => {
    ready();
    vi.mocked(assess).mockReturnValue({
      patternMatches: false,
      patternMismatch: "feature-flagged, but the diff adds no flag",
      clusterFacing: false,
      unverified: [],
    });
    expect(await run()).toMatchObject({
      ok: false,
      patternMatches: false,
      patternMismatch: "feature-flagged, but the diff adds no flag",
    });
  });
});

describe("precheck gives the audits and hostname claims the api that gathering made", () => {
  it("reads the lengths and the claims of the PR's own files through that api", async () => {
    ready();
    await run();
    expect(vi.mocked(lengthAudit).mock.calls[0]?.[0]).toBe(API);
    expect(vi.mocked(hostnameClaims).mock.calls[0]?.[0].api).toBe(API);
  });
});

describe("precheck hands the gathering step the PR and its declaration", () => {
  it("gathers with the context, root, repo, PR, view, reviewers and declaration", async () => {
    ready();
    await run();
    expect(gatheredOf).toHaveBeenCalledExactlyOnceWith({
      context: expect.anything(),
      root: ROOT,
      repo: REPO,
      pr: 42,
      view: PR_VIEW,
      reviewers: REVIEWERS,
      declaration: DECLARED,
    });
  });
});

describe("precheck carries the inventory changes a diff makes", () => {
  it("adds them to the report, and adds nothing when the inventory is untouched", async () => {
    ready();
    vi.mocked(gatherGuardrailChanges).mockResolvedValue(["a:audit>enforce"]);
    expect(await run()).toMatchObject({
      guardrailChanges: ["a:audit>enforce"],
    });
    expect(vi.mocked(gatherGuardrailChanges).mock.calls[0]?.slice(1)).toEqual([
      expect.any(Function),
      REPO,
      BASE,
      HEAD,
    ]);
    vi.mocked(gatherGuardrailChanges).mockResolvedValue(undefined);
    expect(await run()).not.toHaveProperty("guardrailChanges");
  });
});

describe("precheck names a gh failure instead of reporting a verdict", () => {
  it("lets the error of reading the PR through, gathering no check", async () => {
    vi.mocked(readPr).mockRejectedValue(new JudgeError("no auth"));
    await expect(run()).rejects.toThrow("no auth");
    expect(gatheredOf).not.toHaveBeenCalled();
  });
});

describe("precheck reads a contract's expand step only when its diff needs one", () => {
  const CONTRACT: Declaration = {
    ok: true,
    pattern: "expand-contract",
    idea: "#502",
    expandStep: 547,
  };
  const MISMATCH = {
    patternMatches: false,
    clusterFacing: false,
    unverified: [],
  };
  const CLEAN = { patternMatches: true, clusterFacing: false, unverified: [] };

  it("reads no expand step when the diff already matches the pattern", async () => {
    ready();
    vi.mocked(parseDeclaration).mockReturnValue(CONTRACT);
    await run();
    expect(gatherExpandStep).not.toHaveBeenCalled();
  });

  it("reads no expand step when the PR declares none, even though the diff mismatches", async () => {
    ready();
    vi.mocked(assess).mockReturnValue(MISMATCH);
    await run();
    expect(gatherExpandStep).not.toHaveBeenCalled();
  });

  it("passes a proven expand step to the verdict, and the contract is ready", async () => {
    ready();
    vi.mocked(parseDeclaration).mockReturnValue(CONTRACT);
    vi.mocked(assess).mockReturnValueOnce(MISMATCH).mockReturnValueOnce(CLEAN);
    vi.mocked(gatherExpandStep).mockResolvedValue({ result: "pass" });
    expect(await run()).toMatchObject({
      ok: true,
      checks: { ...PASSING, expandStep: { result: "pass" } },
    });
    expect(gatherExpandStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        pr: 42,
        view: PR_VIEW,
        reviewers: REVIEWERS,
        declared: { idea: "#502", expandStep: 547 },
      }),
    );
    expect(assess).toHaveBeenLastCalledWith(
      "expand-contract",
      HINTS,
      FILES,
      true,
      undefined,
    );
  });

  it("refuses a contract whose expand step is not proven, carrying the check's reason", async () => {
    ready();
    vi.mocked(parseDeclaration).mockReturnValue(CONTRACT);
    vi.mocked(assess).mockReturnValue(MISMATCH);
    vi.mocked(gatherExpandStep).mockResolvedValue({
      result: "missing",
      detail: "no proof",
    });
    expect(await run()).toMatchObject({
      ok: false,
      checks: {
        ...PASSING,
        expandStep: { result: "missing", detail: "no proof" },
      },
    });
  });
});
