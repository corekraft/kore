import { beforeEach, expect, test, vi } from "vitest";
import {
  EMPTY_PLAN,
  digest,
  source as base,
  today,
  version,
} from "./app-eval.fixtures.js";
import { evaluateApp, safetyPatternFailures } from "./app-eval.js";
import type { AppCommit, AppSource } from "./app-source.js";
import { statement } from "./attestation.js";
import { checkCandidate } from "./candidate.js";
import { migrationCarrier } from "./migration-carrier.js";

vi.mock("./attestation.js");
vi.mock("./candidate.js");
vi.mock("./migration-carrier.js");

const input = { version, digest, published: {}, today };
const MANIFEST = '{"service":"leads","flags":[]}';

const appCommit = (pattern: string): AppCommit => ({
  sha: "a".repeat(40),
  message: `feat: change the app\n\nSafety-pattern: ${pattern}\n`,
  changedPaths: ["src/app.ts"],
  flagsText: MANIFEST,
  parentFlagsText: MANIFEST,
});

const turnOnAfter = (...commits: AppCommit[]): AppSource => ({
  ...base,
  flagsText: async () => MANIFEST,
  baseFlagsText: async () => MANIFEST,
  headMessage: async () => "feat: turn it on\n\nSafety-pattern: activation\n",
  headSha: async () => "b".repeat(40),
  changedPaths: async () => commits.flatMap((commit) => commit.changedPaths),
  commits: async () => commits,
});

const attestedPatterns = () =>
  vi
    .mocked(statement)
    .mock.calls.map(([made]) => made.predicate)
    .filter((predicate) => "safetyPattern" in Object(predicate));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkCandidate).mockReturnValue({ failures: [], warnings: [] });
  vi.mocked(migrationCarrier).mockResolvedValue({
    failures: [],
    plan: EMPTY_PLAN as never,
  });
});

test("a flag turn-on outside the app passes the evaluation, and the image is attested as no-behaviour-change", async () => {
  const report = await evaluateApp(turnOnAfter(), input);

  expect(report.failures).toEqual([]);
  expect(report.verdict).toBe("pass");
  expect(attestedPatterns()).toEqual([
    expect.objectContaining({ safetyPattern: "no-behaviour-change" }),
  ]);
});

test("an app commit before a flag turn-on is attested with its own pattern", async () => {
  const report = await evaluateApp(
    turnOnAfter(appCommit("branch-by-abstraction")),
    input,
  );

  expect(report.verdict).toBe("pass");
  expect(attestedPatterns()).toEqual([
    expect.objectContaining({ safetyPattern: "branch-by-abstraction" }),
  ]);
});

test("a turn-on that itself changes an app source file fails the evaluation and names the file", async () => {
  const report = await evaluateApp(turnOnAfter(appCommit("activation")), input);

  expect(report.verdict).toBe("fail");
  expect(report.failures).toEqual([
    "commit aaaaaaa (feat: change the app): activation only turns a flag on, and this commit also changes src/app.ts; put the change in its own pull request with the safety pattern that fits it",
  ]);
});

test("the pull request check of an app still refuses a flag turn-on, alone or in a range", async () => {
  const refused = [
    'Safety-pattern must be one of no-behaviour-change, feature-flagged, dark-launched, expand-contract, branch-by-abstraction; got "activation"',
  ];
  expect(
    await safetyPatternFailures(turnOnAfter(), { identitySource: true }),
  ).toEqual(refused);
  expect(
    await safetyPatternFailures(
      turnOnAfter(appCommit("branch-by-abstraction"), appCommit("activation")),
      { identitySource: true },
    ),
  ).toEqual(refused);
});

test("a turn-on that adds a migration fails the evaluation and names the migration", async () => {
  const migration = {
    ...appCommit("activation"),
    changedPaths: ["migrations/V2__note.sql"],
  };
  const report = await evaluateApp(turnOnAfter(migration), input);

  expect(report.verdict).toBe("fail");
  expect(report.failures).toEqual([
    expect.stringContaining("also changes migrations/V2__note.sql"),
  ]);
});
