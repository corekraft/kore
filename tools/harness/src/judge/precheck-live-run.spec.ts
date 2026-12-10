import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherChecks,
  gatherExpandStep,
  gatherGuardrailChanges,
  hostnameClaims,
  lengthAudit,
  type Checks,
  type PrView,
} from "./checks.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import { withLiveRun } from "./live-run.js";
import { flagSources, withManifestSides } from "./manifest-source.js";
import type { Api } from "./manifest-source.js";
import {
  declarationOf,
  frictionFields,
  hintsOf,
  releaseEvidence,
  verdictReport,
  withMode,
  type Declaration,
  type Hints,
} from "./precheck-pattern.js";
import { precheck } from "./precheck.js";
import { fakeDeps, NO_CLAIMS } from "./precheck-support.js";
import { apiFor, readDiff, readPr } from "./pr-read.js";
import { assess } from "./verdict.js";

vi.mock("./checks.js");
vi.mock("./diff.js");
vi.mock("./live-run.js");
vi.mock("./manifest-source.js");
vi.mock("./pr-read.js");
vi.mock("./precheck-light.js");
vi.mock("./precheck-pattern.js");
vi.mock("./verdict.js");

const ROOT = "/repo";
const REPO = "corekraft/kore";
const BASE = "base0000";
const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const REVIEWERS = ["reviewer-bot"];
const API = vi.fn<Api>();
const RAW_DIFF = "diff --git a/a.ts b/a.ts\n";

const PR_VIEW: PrView = {
  baseSha: BASE,
  body: "Safety pattern: expand-contract\nNo flag: No flag can hold a first install.",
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
const FILES: ChangedFile[] = [];
const DECLARED: Declaration = {
  ok: true,
  pattern: "expand-contract",
  idea: "#10",
  expandStep: undefined,
  noFlag: "No flag can hold a first install.",
  liveRun: "https://github.com/corekraft/kore/pull/42#issuecomment-9001",
};

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});
const run = () => precheck(context(), ROOT, REPO, 42, REVIEWERS);

function ready(): void {
  vi.mocked(readPr).mockResolvedValue(PR_VIEW);
  vi.mocked(declarationOf).mockResolvedValue(DECLARED);
  vi.mocked(readDiff).mockResolvedValue({ text: RAW_DIFF, local: false });
  vi.mocked(apiFor).mockReturnValue(API);
  vi.mocked(parseDiff).mockReturnValue(FILES);
  vi.mocked(withManifestSides).mockResolvedValue(FILES);
  vi.mocked(flagSources).mockResolvedValue({ overlays: [], constants: [] });
  vi.mocked(hintsOf).mockResolvedValue(HINTS);
  vi.mocked(withMode).mockReturnValue(HINTS);
  vi.mocked(releaseEvidence).mockResolvedValue(undefined);
  vi.mocked(verdictReport).mockReturnValue({});
  vi.mocked(frictionFields).mockReturnValue({});
  vi.mocked(gatherChecks).mockResolvedValue(PASSING);
  vi.mocked(gatherExpandStep).mockResolvedValue({ result: "pass" });
  vi.mocked(gatherGuardrailChanges).mockResolvedValue([]);
  vi.mocked(lengthAudit).mockResolvedValue([]);
  vi.mocked(castAudit).mockReturnValue([]);
  vi.mocked(closingAudit).mockReturnValue([]);
  vi.mocked(assess).mockReturnValue({
    patternMatches: true,
    clusterFacing: false,
    unverified: [],
  });
  vi.mocked(hostnameClaims).mockResolvedValue(NO_CLAIMS);
  vi.mocked(withLiveRun).mockImplementation(
    async (_api, _repo, _declared, r) => r,
  );
}

describe("precheck hands the declaration and its report to the live run check", () => {
  it("gives the api, the repository, the declaration and the report to withLiveRun, and returns its result", async () => {
    ready();
    const checked = {
      pr: 42,
      head: HEAD,
      ok: true,
      reviewers: REVIEWERS,
      pattern: "expand-contract" as const,
      idea: "#10",
      declaration: { ok: true as const },
      checks: PASSING,
      hints: HINTS,
      patternMatches: true,
      unverified: [],
    };
    vi.mocked(withLiveRun).mockResolvedValue({
      ...checked,
      liveRun: { result: "pass", detail: "comment" },
    });
    const result = await run();
    expect(withLiveRun).toHaveBeenCalledWith(
      API,
      REPO,
      DECLARED,
      expect.objectContaining({ pr: 42, head: HEAD }),
    );
    expect(result.liveRun).toEqual({ result: "pass", detail: "comment" });
  });

  it("is not ready when withLiveRun says the live run check failed", async () => {
    ready();
    vi.mocked(withLiveRun).mockImplementation(
      async (_api, _repo, _declared, r) => ({
        ...r,
        ok: false,
        liveRun: { result: "fail", detail: "no live run comment" },
      }),
    );
    const result = await run();
    expect(result.ok).toBe(false);
    expect(result.liveRun).toEqual({
      result: "fail",
      detail: "no live run comment",
    });
  });
});
