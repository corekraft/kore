import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherChecks,
  hostnameClaims,
  lengthAudit,
  type PrView,
} from "./checks.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import { withManifestSides, type Api } from "./manifest-source.js";
import {
  declarationOf,
  frictionFields,
  hintsOf,
  verdictReport,
  withMode,
  type Declaration,
} from "./precheck-pattern.js";
import { precheck } from "./precheck.js";
import { lightFields } from "./precheck-light.js";
import { fakeDeps, NO_CLAIMS } from "./precheck-support.js";
import { apiFor, readDiff, readPr } from "./pr-read.js";
import { assess } from "./verdict.js";

vi.mock("./live-run.js", () => ({
  withLiveRun: async (...[, , , report]: unknown[]) => report,
}));
vi.mock("./checks.js");
vi.mock("./diff.js");
vi.mock("./manifest-source.js");
vi.mock("./pr-read.js");
vi.mock("./precheck-app.js");
vi.mock("./precheck-light.js");
vi.mock("./precheck-pattern.js");
vi.mock("./verdict.js");

const ROOT = "/repo";
const DECLARED: Declaration = {
  ok: true,
  pattern: "feature-flagged",
  idea: "#10",
  expandStep: undefined,
};
const FILES: ChangedFile[] = [];
const RAW_DIFF = "diff --git a/a.ts b/a.ts\n";
const REASONS = [
  "The `light-path` flag is off, so this pull request takes the full path.",
];
const runner = { run: vi.fn<Runner["run"]>() };

function ready(): void {
  const view: PrView = {
    baseSha: "base0000",
    body: "Safety pattern: feature-flagged",
    comments: [],
    headCommittedAt: undefined,
    headSha: "abc1234def5678abc1234def5678abc1234def56",
    rollup: [],
  };
  const pass = { result: "pass" as const };
  vi.mocked(readPr).mockResolvedValue(view);
  vi.mocked(declarationOf).mockResolvedValue(DECLARED);
  vi.mocked(readDiff).mockResolvedValue({ text: RAW_DIFF, local: false });
  vi.mocked(apiFor).mockReturnValue(vi.fn<Api>());
  vi.mocked(parseDiff).mockReturnValue(FILES);
  vi.mocked(withManifestSides).mockResolvedValue(FILES);
  vi.mocked(hintsOf).mockResolvedValue({ flags: [], flagPresentAndOff: true });
  vi.mocked(withMode).mockImplementation((hints) => hints);
  vi.mocked(verdictReport).mockReturnValue({});
  vi.mocked(frictionFields).mockReturnValue({});
  vi.mocked(gatherChecks).mockResolvedValue({
    ci: pass,
    scan: pass,
    coverage: pass,
    principlesReview: pass,
  });
  vi.mocked(lengthAudit).mockResolvedValue([]);
  vi.mocked(castAudit).mockReturnValue([]);
  vi.mocked(closingAudit).mockReturnValue([]);
  vi.mocked(assess).mockReturnValue({
    patternMatches: true,
    clusterFacing: false,
    unverified: [],
  });
  vi.mocked(hostnameClaims).mockResolvedValue(NO_CLAIMS);
  vi.mocked(lightFields).mockResolvedValue({
    light: false,
    lightReasons: REASONS,
  });
}

const run = () =>
  precheck(
    { json: false, options: {}, deps: fakeDeps(runner) },
    ROOT,
    "corekraft/kore",
    42,
    ["reviewer-bot"],
  );

describe("precheck reports the light fields beside an unchanged verdict", () => {
  it("reports light false with its reasons, and keeps the verdict ready", async () => {
    ready();
    expect(await run()).toMatchObject({
      ok: true,
      light: false,
      lightReasons: REASONS,
    });
  });

  it("gives the light read the context, the root, the declaration, the files and the raw diff", async () => {
    ready();
    await run();
    expect(lightFields).toHaveBeenCalledWith(
      expect.objectContaining({ deps: expect.anything() }),
      ROOT,
      DECLARED,
      FILES,
      RAW_DIFF,
    );
  });

  it("reads no light fields for a declaration that is invalid", async () => {
    ready();
    vi.mocked(declarationOf).mockResolvedValue({
      ok: false,
      reason: "The PR declares no safety pattern.",
    });
    await run();
    expect(lightFields).not.toHaveBeenCalled();
  });
});
