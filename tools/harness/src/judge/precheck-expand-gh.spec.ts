import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherGuardrailChanges,
  hostnameClaims,
  lengthAudit,
  type PrView,
} from "./checks.js";
import { parseDeclaration, type Declaration } from "./declaration.js";
import { hintsFor, type Hints } from "./hints.js";
import { flagSources } from "./manifest-source.js";
import { precheck } from "./precheck.js";
import { gatheredOf } from "./precheck-checks.js";
import { fakeDeps, NO_CLAIMS } from "./precheck-support.js";
import { readPr } from "./pr-read.js";
import { retirementOf } from "./retire-gather.js";
import { trustOf } from "./trusted-comments.js";
import { assess } from "./verdict.js";

vi.mock("./checks.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./checks.js")>()),
  castAudit: vi.fn(),
  closingAudit: vi.fn(),
  gatherGuardrailChanges: vi.fn(),
  hostnameClaims: vi.fn(),
  lengthAudit: vi.fn(),
}));
vi.mock("./declaration.js");
vi.mock("./hints.js");
vi.mock("./live-run.js", () => ({
  attachLiveRun: async (...[, , , report]: unknown[]) => report,
}));
vi.mock("./manifest-source.js");
vi.mock("./precheck-checks.js");
vi.mock("./pr-read.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./pr-read.js")>()),
  readPr: vi.fn(),
}));
vi.mock("./retire-gather.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./retire-gather.js")>()),
  retirementOf: vi.fn(),
}));
vi.mock("./trusted-comments.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./trusted-comments.js")>()),
  trustOf: vi.fn(),
}));
vi.mock("./verdict.js");

const ROOT = "/repo";
const REPO = "corekraft/kore";
const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const REVIEWERS = ["junners"];
const PR_VIEW: PrView = {
  baseSha: "base0000",
  body: "Safety pattern: expand-contract",
  comments: [],
  headCommittedAt: "2026-11-14T16:00:00Z",
  headSha: HEAD,
  rollup: [],
};
const CONTRACT: Declaration = {
  ok: true,
  pattern: "expand-contract",
  idea: "#502",
  expandStep: 547,
};
const HINTS: Hints = { flags: [], flagPresentAndOff: true };
const MISMATCH = {
  patternMatches: false,
  clusterFacing: false,
  unverified: [],
};
const CLEAN = { patternMatches: true, clusterFacing: false, unverified: [] };
const MERGED = JSON.stringify({ mergedAt: "2026-11-14T15:19:20Z" });
const PROOF = "Expand proof: #547 ok";

const MERGED_ARGS = ["pr", "view", "547", "--json", "mergedAt", "--repo", REPO];
const REST_ARGS = [
  "api",
  "repos/corekraft/kore/issues/502/comments",
  "--paginate",
  "--slurp",
];
const ISSUE_ARGS = [
  "issue",
  "view",
  "502",
  "--json",
  "comments",
  "--repo",
  REPO,
];

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});

function answer(replies: ReadonlyArray<readonly [readonly string[], string]>) {
  runner.run.mockImplementation(async (_command, args) => {
    const reply = replies.find(
      ([expected]) => expected.join(" ") === args.join(" "),
    );
    if (reply === undefined) {
      throw new Error(`unexpected gh arguments: ${args.join(" ")}`);
    }
    return { stdout: reply[1], stderr: "", code: 0 };
  });
}

function ready(): void {
  vi.mocked(readPr).mockResolvedValue(PR_VIEW);
  vi.mocked(parseDeclaration).mockReturnValue(CONTRACT);
  vi.mocked(flagSources).mockResolvedValue({ overlays: [], constants: [] });
  vi.mocked(hintsFor).mockReturnValue(HINTS);
  vi.mocked(gatheredOf).mockResolvedValue({
    api: vi.fn(),
    files: [],
    base: {
      ci: { result: "pass" },
      scan: { result: "pass" },
      coverage: { result: "pass" },
      principlesReview: { result: "pass" },
    },
    light: false,
    lightReasons: [],
  });
  vi.mocked(gatherGuardrailChanges).mockResolvedValue([]);
  vi.mocked(lengthAudit).mockResolvedValue([]);
  vi.mocked(castAudit).mockReturnValue([]);
  vi.mocked(closingAudit).mockReturnValue([]);
  vi.mocked(hostnameClaims).mockResolvedValue(NO_CLAIMS);
  vi.mocked(retirementOf).mockResolvedValue(undefined);
  vi.mocked(assess).mockReturnValueOnce(MISMATCH).mockReturnValueOnce(CLEAN);
}

describe("precheck reads an expand step's comments with the gh arguments each read takes", () => {
  it("reads the idea's comments from REST, with no --repo, while marker-known-authors is on", async () => {
    ready();
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });
    answer([
      [MERGED_ARGS, MERGED],
      [
        REST_ARGS,
        JSON.stringify([
          [
            {
              body: PROOF,
              user: { login: "junners", type: "User" },
              created_at: "2026-11-14T17:00:00Z",
            },
          ],
        ]),
      ],
    ]);

    expect(await precheck(context(), ROOT, REPO, 42, REVIEWERS)).toMatchObject({
      ok: true,
      checks: { expandStep: { result: "pass" } },
    });
    expect(runner.run).toHaveBeenCalledWith("gh", REST_ARGS, {
      cwd: ROOT,
    });
  });

  it("reads the idea's issue view, with --repo, while marker-known-authors is off", async () => {
    ready();
    vi.mocked(trustOf).mockResolvedValue(undefined);
    answer([
      [MERGED_ARGS, MERGED],
      [
        ISSUE_ARGS,
        JSON.stringify({
          comments: [
            {
              body: PROOF,
              author: { login: "junners" },
              createdAt: "2026-11-14T17:00:00Z",
            },
          ],
        }),
      ],
    ]);

    expect(await precheck(context(), ROOT, REPO, 42, REVIEWERS)).toMatchObject({
      ok: true,
      checks: { expandStep: { result: "pass" } },
    });
    expect(runner.run).toHaveBeenCalledWith("gh", ISSUE_ARGS, { cwd: ROOT });
  });
});
