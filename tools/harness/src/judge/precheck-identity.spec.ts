import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  hostnameClaims,
  lengthAudit,
  readIdentity,
  parsePrView,
  type Checks,
  type PrView,
} from "./checks.js";
import { parseDeclaration, type Declaration } from "./declaration.js";
import { hintsFor, type Hints } from "./hints.js";
import { gatheredOf } from "./precheck-checks.js";
import { precheck } from "./precheck.js";
import { fakeDeps, ghAnswering } from "./precheck-support.js";
import { assess } from "./verdict.js";

vi.mock("../marker-author/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../marker-author/index.js")>()),
  markerAuthorsOn: vi.fn(),
}));
vi.mock("./trusted-comments.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./trusted-comments.js")>()),
  trustOf: vi.fn(),
}));
vi.mock("./precheck-checks.js");
vi.mock("./live-run.js", () => ({
  attachLiveRun: async (...[, , , report]: unknown[]) => report,
}));
vi.mock("./checks.js");
vi.mock("./declaration.js");
vi.mock("./hints.js");
vi.mock("./manifest-source.js");
vi.mock("./release-evidence.js");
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
  runner.run.mockImplementation(ghAnswering(""));
  vi.mocked(parsePrView).mockReturnValue({
    baseSha: BASE,
    body: "Safety pattern: no-behaviour-change",
    comments: [],
    headCommittedAt: undefined,
    headSha: HEAD,
    rollup: [],
  } as PrView);
  vi.mocked(parseDeclaration).mockReturnValue({
    ok: true,
    pattern: "no-behaviour-change",
    idea: "#10",
    expandStep: undefined,
  } as Declaration);
  vi.mocked(gatheredOf).mockResolvedValue({
    api: vi.fn(),
    files: [],
    base: PASSING,
    light: false,
  });
  vi.mocked(hintsFor).mockReturnValue({} as Hints);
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

describe("precheck gives the verdict the paths the identity check proved", () => {
  it("runs the identity check between the PR's base and head and hands its proven paths to assess", async () => {
    ready();
    const proven = new Set(["apps/a.yaml"]);
    vi.mocked(readIdentity).mockResolvedValue(proven);
    await run();
    expect(readIdentity).toHaveBeenCalledWith(
      expect.objectContaining({
        root: "/repo",
        pattern: "no-behaviour-change",
      }),
      expect.objectContaining({ baseSha: BASE, headSha: HEAD }),
      [],
      expect.any(Function),
    );
    expect(assess).toHaveBeenCalledExactlyOnceWith(
      "no-behaviour-change",
      {},
      [],
      false,
      proven,
    );
  });

  it("records an unavailable identity check as an unverified finding", async () => {
    ready();
    vi.mocked(readIdentity).mockImplementation(
      (_run, _range, _files, unavailable) => {
        unavailable("identity check unavailable: output is not JSON; fix it");
        return Promise.resolve(new Set());
      },
    );
    const report = await run();
    expect(report.unverified).toContain(
      "identity check unavailable: output is not JSON; fix it",
    );
  });
});
