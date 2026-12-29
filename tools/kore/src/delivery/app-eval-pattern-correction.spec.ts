import { beforeEach, expect, test, vi } from "vitest";
import { evaluateApp, safetyPatternFailures } from "./app-eval.js";
import { statement } from "./attestation.js";
import { checkCandidate } from "./candidate.js";
import { migrationCarrier } from "./migration-carrier.js";
import { EMPTY_PLAN, digest, version, today } from "./app-eval.fixtures.js";
import {
  CORRECTED_SHA,
  OTHER_SHA,
  TICKET,
  UNDERCURRENT_PATHS,
  UNDERCURRENT_SHA,
  UNDERCURRENT_SUBJECT,
  UNDERCURRENT_TEST,
  UNDERCURRENT_TICKET,
  credentialFilter,
  plain,
  sourceOf,
  undercurrentBuild,
} from "./app-eval-pattern-correction.fixtures.js";

vi.mock("./attestation.js");
vi.mock("./candidate.js");
vi.mock("./migration-carrier.js");

const input = { version, digest, published: {}, today };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkCandidate).mockReturnValue({ failures: [], warnings: [] });
  vi.mocked(migrationCarrier).mockResolvedValue({
    failures: [],
    plan: EMPTY_PLAN as never,
  });
});

test("a range whose commit carries the wrong pattern of a correction passes with the right one, and the report says the correction was used", async () => {
  const source = sourceOf(
    [credentialFilter(CORRECTED_SHA, "branch-by-abstraction"), plain],
    {
      sha: plain.sha,
      message: plain.message,
      flags: ["leads.credential-filter"],
    },
  );

  const report = await evaluateApp(source, input);

  expect(report.verdict).toBe("pass");
  expect(report.warnings).toEqual([
    `commit 4f7efd2 (feat: add the credential filter): safety pattern corrected from branch-by-abstraction to feature-flagged by correction ${TICKET}`,
  ]);
  expect(statement).toHaveBeenCalledWith(
    expect.objectContaining({
      predicate: expect.objectContaining({ safetyPattern: "feature-flagged" }),
    }),
  );
});

test("the precheck of a range that holds a corrected commit gives no failure", async () => {
  const source = sourceOf(
    [credentialFilter(CORRECTED_SHA, "branch-by-abstraction"), plain],
    {
      sha: plain.sha,
      message: plain.message,
      flags: ["leads.credential-filter"],
    },
  );

  expect(
    await safetyPatternFailures(source, { identitySource: false }),
  ).toEqual([]);
});

test("a commit with the sha of a correction but another trailer is judged by its own trailer", async () => {
  const source = sourceOf(
    [credentialFilter(CORRECTED_SHA, "dark-launched"), plain],
    {
      sha: plain.sha,
      message: plain.message,
      flags: ["leads.credential-filter"],
    },
  );

  const report = await evaluateApp(source, input);

  expect(report.verdict).toBe("fail");
  expect(report.failures).toEqual([
    "commit 4f7efd2 (feat: add the credential filter): a new flag (leads.credential-filter) needs the safety pattern feature-flagged, not dark-launched",
  ]);
  expect(report.warnings).toEqual([]);
});

test("a commit with the wrong trailer of a correction under another sha is judged by its own trailer", async () => {
  const source = sourceOf(
    [credentialFilter(OTHER_SHA, "branch-by-abstraction"), plain],
    {
      sha: plain.sha,
      message: plain.message,
      flags: ["leads.credential-filter"],
    },
  );

  const report = await evaluateApp(source, input);

  expect(report.verdict).toBe("fail");
  expect(report.failures).toEqual([
    "commit aaaaaaa (feat: add the credential filter): a new flag (leads.credential-filter) needs the safety pattern feature-flagged, not branch-by-abstraction",
  ]);
});

test("a correction is never a skip: the corrected pattern still fails a migration rule", async () => {
  const source = sourceOf(
    [
      credentialFilter(CORRECTED_SHA, "branch-by-abstraction", [
        "migrations/V5__note.sql",
      ]),
      plain,
    ],
    {
      sha: plain.sha,
      message: plain.message,
      flags: ["leads.credential-filter"],
    },
  );

  const report = await evaluateApp(source, input);

  expect(report.verdict).toBe("fail");
  expect(report.failures).toEqual([
    "commit 4f7efd2 (feat: add the credential filter): a migration under migrations/ needs the safety pattern expand-contract, not feature-flagged",
  ]);
});

test("a single-commit range applies the correction to the head commit by its full sha", async () => {
  const source = sourceOf([], {
    sha: CORRECTED_SHA,
    message:
      "feat: add the credential filter\n\nSafety-pattern: branch-by-abstraction\n",
    flags: ["leads.credential-filter"],
  });

  const report = await evaluateApp(source, input);

  expect(report.verdict).toBe("pass");
  expect(report.warnings).toEqual([
    `commit 4f7efd2 (feat: add the credential filter): safety pattern corrected from branch-by-abstraction to feature-flagged by correction ${TICKET}`,
  ]);
});

const undercurrentMessage = `${UNDERCURRENT_SUBJECT}\n\nSafety-pattern: no-behaviour-change\nRefs #5181\n`;
const undercurrentWarning = `commit cc4ecb9 (${UNDERCURRENT_SUBJECT}): Identity-test supplied as ${UNDERCURRENT_TEST} by correction ${UNDERCURRENT_TICKET}`;

test("a single commit alone applies the recorded Identity-test correction to the head commit, and the report names the correction and its ticket", async () => {
  const source = sourceOf(
    [],
    {
      sha: UNDERCURRENT_SHA,
      message: undercurrentMessage,
      flags: [],
    },
    UNDERCURRENT_PATHS,
  );

  const report = await evaluateApp(source, { ...input, identitySource: true });

  expect(report.verdict).toBe("pass");
  expect(report.warnings).toEqual([undercurrentWarning]);
});

test("a range of two commits applies the recorded Identity-test correction to the undercurrent commit, and the report names the correction and its ticket", async () => {
  const source = sourceOf([undercurrentBuild(), plain], {
    sha: plain.sha,
    message: plain.message,
    flags: ["leads.credential-filter"],
  });

  const report = await evaluateApp(source, { ...input, identitySource: true });

  expect(report.verdict).toBe("pass");
  expect(report.warnings).toEqual([undercurrentWarning]);
});

test("refuses the Identity-test correction for a single commit that already has an Identity-test trailer", async () => {
  const source = sourceOf(
    [],
    {
      sha: UNDERCURRENT_SHA,
      message: `${UNDERCURRENT_SUBJECT}\n\nSafety-pattern: no-behaviour-change\nIdentity-test: ${UNDERCURRENT_TEST}\n`,
      flags: [],
    },
    UNDERCURRENT_PATHS,
  );

  const report = await evaluateApp(source, { ...input, identitySource: true });

  expect(report.verdict).toBe("fail");
  expect(report.failures).toEqual([
    `pattern correction ${UNDERCURRENT_SHA}: the commit already has an Identity-test trailer (${UNDERCURRENT_TEST}); remove the identityTest entry ${UNDERCURRENT_TICKET}`,
  ]);
  expect(report.warnings).toEqual([]);
});
