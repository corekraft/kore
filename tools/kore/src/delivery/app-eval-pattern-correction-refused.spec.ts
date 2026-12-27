import { beforeEach, expect, test, vi } from "vitest";
import { evaluateApp } from "./app-eval.js";
import { checkCandidate } from "./candidate.js";
import { migrationCarrier } from "./migration-carrier.js";
import { EMPTY_PLAN, digest, version, today } from "./app-eval.fixtures.js";
import {
  CORRECTED_SHA,
  credentialFilter,
  plain,
  sourceOf,
} from "./app-eval-pattern-correction.fixtures.js";

vi.mock("./candidate.js");
vi.mock("./migration-carrier.js");
vi.mock("./pattern-correction.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./pattern-correction.js")>()),
  PATTERN_CORRECTIONS: [
    {
      sha: "4f7efd2",
      wrong: "branch-by-abstraction",
      right: "feature-flagged",
      ticket: "https://github.com/corekraft/kore/issues/9275",
    },
  ],
}));

const input = { version, digest, published: {}, today };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkCandidate).mockReturnValue({ failures: [], warnings: [] });
  vi.mocked(migrationCarrier).mockResolvedValue({
    failures: [],
    plan: EMPTY_PLAN as never,
  });
});

test("a correction with a short sha fails the publish evaluation, names the entry, and corrects no commit", async () => {
  const source = sourceOf(
    [credentialFilter(CORRECTED_SHA, "branch-by-abstraction"), plain],
    {
      sha: plain.sha,
      message: plain.message,
      flags: ["leads.credential-filter"],
    },
  );

  const report = await evaluateApp(source, input);

  expect(report.verdict).toBe("fail");
  expect(report.failures).toEqual([
    `pattern correction ${CORRECTED_SHA.slice(0, 7)}: the sha must be the full 40 lower-case hex commit id; got "${CORRECTED_SHA.slice(0, 7)}". Use the full sha from git rev-parse`,
    "commit 4f7efd2 (feat: add the credential filter): a new flag (leads.credential-filter) needs the safety pattern feature-flagged, not branch-by-abstraction",
  ]);
  expect(report.warnings).toEqual([]);
});
