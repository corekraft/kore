import { vi } from "vitest";
import {
  castAudit,
  closingAudit,
  hostnameClaims,
  lengthAudit,
  type Checks,
  type PrView,
} from "./checks.js";
import { parseDeclaration, type Declaration } from "./declaration.js";
import type { ChangedFile } from "./diff.js";
import { gatheredOf } from "./precheck-checks.js";
import { NO_CLAIMS } from "./precheck-support.js";
import { readPr } from "./pr-read.js";
import {
  apiOf,
  MERGE,
  type Tree,
} from "./precheck-app-flag-refusals-support.js";

const HEAD = "abc1234def5678abc1234def5678abc1234def56";

const PASSING: Checks = {
  ci: { result: "pass" },
  scan: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "pass" },
};

const PR_VIEW: PrView = {
  baseSha: MERGE,
  body: "Safety pattern: feature-flagged",
  comments: [],
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
};

const DECLARED: Declaration = {
  ok: true,
  pattern: "feature-flagged",
  idea: "#10",
  expandStep: undefined,
};

export function arrange(tree: Tree, files: ChangedFile[]): void {
  vi.mocked(readPr).mockResolvedValue(PR_VIEW);
  vi.mocked(parseDeclaration).mockReturnValue(DECLARED);
  vi.mocked(gatheredOf).mockResolvedValue({
    api: apiOf(tree),
    files,
    base: PASSING,
    light: false,
  });
  vi.mocked(lengthAudit).mockResolvedValue([]);
  vi.mocked(castAudit).mockReturnValue([]);
  vi.mocked(closingAudit).mockReturnValue([]);
  vi.mocked(hostnameClaims).mockResolvedValue(NO_CLAIMS);
}
