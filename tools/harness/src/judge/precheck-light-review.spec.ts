import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherChecks,
  hostnameClaims,
  lengthAudit,
  type Check,
  type Checks,
  type PrView,
} from "./checks.js";
import { parseDeclaration, type Declaration } from "./declaration.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import { hintsFor, type Hints } from "./hints.js";
import { lightReview } from "./light-review.js";
import { flagSources, withManifestSides } from "./manifest-source.js";
import { lightFields } from "./precheck-light.js";
import { precheck } from "./precheck.js";
import { fakeDeps, NO_CLAIMS } from "./precheck-support.js";
import { apiFor, readDiff, readPr } from "./pr-read.js";
import { assess } from "./verdict.js";

vi.mock("./checks.js");
vi.mock("./declaration.js");
vi.mock("./diff.js");
vi.mock("./hints.js");
vi.mock("./light-review.js");
vi.mock("./manifest-source.js");
vi.mock("./precheck-light.js");
vi.mock("./pr-read.js");
vi.mock("./release-evidence.js");
vi.mock("./verdict.js");

const ROOT = "/repo";
const REPO = "corekraft/kore";
const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const REVIEWERS = ["reviewer-bot"];
const PR_VIEW: PrView = {
  baseSha: "base0000",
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
const NO_REVIEW_COMMENT: Check = {
  result: "missing",
  detail: "no `principles-review:` comment",
};
const DECLARED: Declaration = {
  ok: true,
  pattern: "feature-flagged",
  idea: "#10",
  expandStep: undefined,
};
const HINTS: Hints = { flags: [], flagPresentAndOff: true };

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});
const run = () => precheck(context(), ROOT, REPO, 42, REVIEWERS);

function ready(): void {
  vi.mocked(readPr).mockResolvedValue(PR_VIEW);
  vi.mocked(parseDeclaration).mockReturnValue(DECLARED);
  vi.mocked(readDiff).mockResolvedValue({ text: "", local: false });
  vi.mocked(apiFor).mockReturnValue(vi.fn());
  vi.mocked(parseDiff).mockReturnValue([] as ChangedFile[]);
  vi.mocked(withManifestSides).mockResolvedValue([]);
  vi.mocked(flagSources).mockResolvedValue({ overlays: [], constants: [] });
  vi.mocked(hintsFor).mockReturnValue(HINTS);
  vi.mocked(gatherChecks).mockResolvedValue({ ...PASSING });
  vi.mocked(lengthAudit).mockResolvedValue([]);
  vi.mocked(castAudit).mockReturnValue([]);
  vi.mocked(closingAudit).mockReturnValue([]);
  vi.mocked(assess).mockReturnValue({
    patternMatches: true,
    clusterFacing: false,
    unverified: [],
  });
  vi.mocked(hostnameClaims).mockResolvedValue(NO_CLAIMS);
  vi.mocked(lightFields).mockResolvedValue({ light: false });
}

describe("precheck gives a light pull request its light review of principles-review", () => {
  it("is ready with no review comment when the pull request is light", async () => {
    ready();
    vi.mocked(gatherChecks).mockResolvedValue({
      ...PASSING,
      principlesReview: NO_REVIEW_COMMENT,
    });
    vi.mocked(lightFields).mockResolvedValue({ light: true });
    vi.mocked(lightReview).mockReturnValue({ result: "pass" });
    expect(await run()).toMatchObject({
      ok: true,
      light: true,
      checks: { principlesReview: { result: "pass" } },
    });
    expect(lightReview).toHaveBeenCalledWith(PR_VIEW);
  });

  it("keeps the full review check, so a missing comment blocks, when the pull request is not light", async () => {
    ready();
    vi.mocked(gatherChecks).mockResolvedValue({
      ...PASSING,
      principlesReview: NO_REVIEW_COMMENT,
    });
    expect(await run()).toMatchObject({
      ok: false,
      light: false,
      checks: { principlesReview: NO_REVIEW_COMMENT },
    });
    expect(lightReview).not.toHaveBeenCalled();
  });

  it("still blocks a light pull request whose light review fails, and names the violations", async () => {
    ready();
    vi.mocked(lightFields).mockResolvedValue({ light: true });
    vi.mocked(lightReview).mockReturnValue({
      result: "fail",
      detail: "2 violations",
    });
    expect(await run()).toMatchObject({
      ok: false,
      checks: {
        principlesReview: { result: "fail", detail: "2 violations" },
      },
    });
  });
});
