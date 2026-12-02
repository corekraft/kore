import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherChecks,
  hostnameClaims,
  lengthAudit,
  parsePrView,
  type Checks,
  type PrView,
} from "./checks.js";
import {
  identityCheckGreen,
  parseDeclaration,
  type Declaration,
} from "./declaration.js";
import { parseDiff } from "./diff.js";
import { hintsFor, type Hints } from "./hints.js";
import { withManifestSides } from "./manifest-source.js";
import { precheck } from "./precheck.js";
import { fakeDeps } from "./precheck-support.js";
import { assess } from "./verdict.js";

vi.mock("./checks.js");
vi.mock("./declaration.js");
vi.mock("./diff.js");
vi.mock("./hints.js");
vi.mock("./manifest-source.js");
vi.mock("./verdict.js");

const REPO = "corekraft/kore";
const BASE = "main-tip";
const HEAD = "pr-head";
const PASSING: Checks = {
  ci: { result: "pass" },
  scan: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "pass" },
};

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});
const run = () => precheck(context(), "/repo", REPO, 42, ["reviewer-bot"]);

function ready(): void {
  runner.run.mockResolvedValue({ stdout: "", stderr: "", code: 0 });
  vi.mocked(parsePrView).mockReturnValue({
    baseSha: BASE,
    body: "Safety pattern: feature-flagged",
    comments: [],
    headCommittedAt: undefined,
    headSha: HEAD,
    rollup: [],
  } as PrView);
  vi.mocked(parseDeclaration).mockReturnValue({
    ok: true,
    pattern: "feature-flagged",
    idea: "#10",
    expandStep: undefined,
  } as Declaration);
  vi.mocked(parseDiff).mockReturnValue([]);
  vi.mocked(withManifestSides).mockResolvedValue([]);
  vi.mocked(hintsFor).mockReturnValue({} as Hints);
  vi.mocked(gatherChecks).mockResolvedValue(PASSING);
  vi.mocked(lengthAudit).mockResolvedValue([]);
  vi.mocked(hostnameClaims).mockResolvedValue({
    touches: false,
    behindBy: 0,
    refusals: [],
  });
  vi.mocked(castAudit).mockReturnValue([]);
  vi.mocked(closingAudit).mockReturnValue([]);
  vi.mocked(assess).mockReturnValue({
    patternMatches: true,
    clusterFacing: false,
    unverified: [],
  });
}

describe("precheck tells the verdict whether Evidence names a green identity check", () => {
  it.each([false, true])("passes %s from the PR body", async (green) => {
    ready();
    vi.mocked(identityCheckGreen).mockReturnValue(green);
    await run();
    expect(identityCheckGreen).toHaveBeenCalledWith(
      "Safety pattern: feature-flagged",
    );
    expect(assess).toHaveBeenCalledExactlyOnceWith(
      "feature-flagged",
      {},
      [],
      false,
      green,
    );
  });
});
