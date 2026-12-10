import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherChecks,
  hostnameClaims,
  lengthAudit,
  type Checks,
  type PrView,
} from "./checks.js";
import { parseDeclaration, type Declaration } from "./declaration.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import { hintsFor, type Hints } from "./hints.js";
import { flagSources, withManifestSides, type Api } from "./manifest-source.js";
import { precheck } from "./precheck.js";
import { lightFields } from "./precheck-light.js";
import { fakeDeps, NO_CLAIMS } from "./precheck-support.js";
import { apiFor, readDiff, readPr } from "./pr-read.js";
import { assess } from "./verdict.js";

vi.mock("./checks.js");
vi.mock("./declaration.js");
vi.mock("./diff.js");
vi.mock("./hints.js");
vi.mock("./manifest-source.js");
vi.mock("./pr-read.js");
vi.mock("./precheck-light.js");
vi.mock("./verdict.js");

const ROOT = "/repo";
const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const RAW_DIFF = "diff --git a/a.ts b/a.ts\n";
const FILES: ChangedFile[] = [];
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
const HINTS: Hints = { flags: [], flagPresentAndOff: true };
const DECLARED: Declaration = {
  ok: true,
  pattern: "feature-flagged",
  idea: "#10",
  expandStep: undefined,
};
const REASONS = [
  "The `light-path` flag is off, so this pull request takes the full path.",
];
const runner = { run: vi.fn<Runner["run"]>() };
const run = () =>
  precheck(
    { json: false, options: {}, deps: fakeDeps(runner) },
    ROOT,
    "corekraft/kore",
    42,
    ["reviewer-bot"],
  );

function ready(): void {
  vi.mocked(readPr).mockResolvedValue(PR_VIEW);
  vi.mocked(parseDeclaration).mockReturnValue(DECLARED);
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
  vi.mocked(lightFields).mockResolvedValue({
    light: false,
    lightReasons: REASONS,
  });
}

describe("precheck reports whether the light path holds, and why it does not", () => {
  it("reports light false with its reasons, and keeps the verdict ready", async () => {
    ready();
    expect(await run()).toMatchObject({
      ok: true,
      light: false,
      lightReasons: REASONS,
    });
  });

  it("reports light true with no reasons when the light path holds", async () => {
    ready();
    vi.mocked(lightFields).mockResolvedValue({ light: true });
    const report = await run();
    expect(report.light).toBe(true);
    expect(report).not.toHaveProperty("lightReasons");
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

  it("reads no light verdict for a declaration that is invalid", async () => {
    ready();
    vi.mocked(parseDeclaration).mockReturnValue({
      ok: false,
      reason: "The PR declares no safety pattern.",
    });
    await run();
    expect(lightFields).not.toHaveBeenCalled();
  });
});
