import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  challengeOf,
  closingAudit,
  gatherChecks,
  hostnameClaims,
  lengthAudit,
  type Checks,
  type PrView,
  type ReadWriter,
} from "./checks.js";
import { type Declaration } from "./declaration.js";
import { declarationOf } from "./declaration-gate.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import { hintsFor, type Hints } from "./hints.js";
import { flagSources, withManifestSides, type Api } from "./manifest-source.js";
import { precheck } from "./precheck.js";
import {
  frictionFields,
  hintsOf,
  releaseEvidence,
  verdictReport,
  withMode,
} from "./precheck-pattern.js";
import { lightFields } from "./precheck-light.js";
import { fakeDeps, NO_CLAIMS } from "./precheck-support.js";
import { apiFor, readDiff, readPr } from "./pr-read.js";
import { assess } from "./verdict.js";

vi.mock("./checks.js");
vi.mock("./declaration-gate.js");
vi.mock("./diff.js");
vi.mock("./hints.js");
vi.mock("./manifest-source.js");
vi.mock("./pr-read.js");
vi.mock("./precheck-app.js");
vi.mock("./precheck-light.js");
vi.mock("./precheck-pattern.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./precheck-pattern.js")>()),
  frictionFields: vi.fn(),
  hintsOf: vi.fn(),
  releaseEvidence: vi.fn(),
  verdictReport: vi.fn(),
  withMode: vi.fn(),
}));
vi.mock("./release-evidence.js");
vi.mock("./verdict.js");

const ROOT = "/repo";
const REPO = "corekraft/kore";
const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const REVIEWERS = ["reviewer-bot"];
const RAW_DIFF = "diff --git a/a.ts b/a.ts\n";
const PR_VIEW: PrView = {
  baseSha: "base0000",
  body: "Safety pattern: activation",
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
const ACTIVATION: Declaration = {
  ok: true,
  pattern: "activation",
  idea: "#10",
  expandStep: undefined,
};
const MISSING = {
  result: "missing" as const,
  detail: "no challenger verdict for head abc1234d",
};
const WRITER: ReadWriter = () => undefined;

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});
const run = () =>
  precheck(context(), ROOT, REPO, 42, REVIEWERS, { readWriter: WRITER });

function ready(): void {
  vi.mocked(readPr).mockResolvedValue(PR_VIEW);
  vi.mocked(declarationOf).mockResolvedValue(ACTIVATION);
  vi.mocked(readDiff).mockResolvedValue({ text: RAW_DIFF, local: false });
  vi.mocked(apiFor).mockReturnValue(vi.fn<Api>());
  vi.mocked(parseDiff).mockReturnValue(FILES);
  vi.mocked(withManifestSides).mockResolvedValue(FILES);
  vi.mocked(flagSources).mockResolvedValue({ overlays: [], constants: [] });
  vi.mocked(hintsFor).mockReturnValue(HINTS);
  vi.mocked(gatherChecks).mockResolvedValue(PASSING);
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
  vi.mocked(hintsOf).mockResolvedValue(HINTS);
  vi.mocked(withMode).mockReturnValue(HINTS);
  vi.mocked(verdictReport).mockReturnValue({});
  vi.mocked(frictionFields).mockReturnValue({});
  vi.mocked(releaseEvidence).mockResolvedValue(undefined);
}

describe("precheck asks for a challenger verdict on an activation or a judge change", () => {
  it("is not ready when the challenge finds no verdict, so the merge is held", async () => {
    ready();
    vi.mocked(challengeOf).mockResolvedValue({ lightChallenge: MISSING });
    const report = await run();
    expect(report.ok).toBe(false);
    expect(report.checks).toEqual({ ...PASSING, lightChallenge: MISSING });
  });

  it("is not ready when the challenger disagrees with the head, so the merge is held", async () => {
    ready();
    const disagreed = {
      result: "fail" as const,
      detail: "the challenger disagrees with head abc1234d",
    };
    vi.mocked(challengeOf).mockResolvedValue({ lightChallenge: disagreed });
    expect((await run()).ok).toBe(false);
  });

  it("is ready when the challenge finds a verdict that agrees with the head", async () => {
    ready();
    vi.mocked(challengeOf).mockResolvedValue({
      lightChallenge: { result: "pass" },
    });
    expect((await run()).ok).toBe(true);
  });

  it("is ready with no challenge check when the light-path flag is off, as before", async () => {
    ready();
    vi.mocked(challengeOf).mockResolvedValue({});
    const report = await run();
    expect(report.ok).toBe(true);
    expect(report.checks).toEqual(PASSING);
  });

  it("hands the challenge the path a change moved away from, so a move out of the judge still asks", async () => {
    ready();
    const moved = {
      path: "tools/harness/src/cli/moved.ts",
      previousPath: "tools/harness/src/judge/precheck.ts",
    } as ChangedFile;
    vi.mocked(withManifestSides).mockResolvedValue([moved]);
    await run();
    expect(challengeOf).toHaveBeenCalledWith(
      expect.objectContaining({ paths: [moved.path, moved.previousPath] }),
    );
  });
});
