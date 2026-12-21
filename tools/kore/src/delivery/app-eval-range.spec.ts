import { beforeEach, expect, test, vi } from "vitest";
import {
  EMPTY_PLAN,
  HEAD_TEXT,
  BASE_TEXT,
  base,
  digest,
  head,
  source,
  today,
  version,
} from "./app-eval.fixtures.js";
import type { AppCommit, AppSource } from "./app-source.js";
import { evaluateApp, safetyPatternFailures } from "./app-eval.js";
import { statement } from "./attestation.js";
import { checkCandidate } from "./candidate.js";
import { expiredFlags, expiryWarnings } from "./flag-expiry.js";
import { parseFlagsManifest } from "./flags-manifest.js";
import { migrationCarrier } from "./migration-carrier.js";
import { rangePattern } from "./range-pattern.js";
import { patternFailures, safetyTrailer } from "./safety-pattern.js";

vi.mock("./attestation.js");
vi.mock("./candidate.js");
vi.mock("./flag-expiry.js");
vi.mock("./flags-manifest.js");
vi.mock("./migration-carrier.js");
vi.mock("./plaintext-scan.js");
vi.mock("./range-pattern.js");
vi.mock("./safety-pattern.js");

const input = { version, digest, published: {}, today };
const FIRST_TEXT = "first commit flags.yaml";

const first: AppCommit = {
  sha: "aaaaaaa1111",
  message: "feat: add the column\n\nSafety-pattern: expand-contract\n",
  changedPaths: ["migrations/V4__note.sql"],
  addedOrChangedPaths: ["migrations/V4__note.sql"],
  flagsText: FIRST_TEXT,
  parentFlagsText: BASE_TEXT,
};
const second: AppCommit = {
  sha: "bbbbbbb2222",
  message: "feat: add the flag\n\nSafety-pattern: feature-flagged\n",
  changedPaths: ["flags.yaml", "src/checkout.ts"],
  addedOrChangedPaths: ["flags.yaml", "src/checkout.ts"],
  flagsText: HEAD_TEXT,
  parentFlagsText: FIRST_TEXT,
};
const ranged = (commits: AppCommit[]): AppSource => ({
  ...source,
  commits: async () => commits,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkCandidate).mockReturnValue({ failures: [], warnings: [] });
  vi.mocked(parseFlagsManifest).mockImplementation((text) =>
    text === HEAD_TEXT
      ? { manifest: head, failures: [] }
      : { manifest: base, failures: [] },
  );
  vi.mocked(safetyTrailer).mockReturnValue("feature-flagged");
  vi.mocked(patternFailures).mockReturnValue([]);
  vi.mocked(rangePattern).mockReturnValue({
    failures: [],
    pattern: "expand-contract",
  });
  vi.mocked(expiredFlags).mockReturnValue([]);
  vi.mocked(expiryWarnings).mockReturnValue([]);
  vi.mocked(statement).mockImplementation((args) => ({
    _type: "stub",
    subject: [],
    predicateType: args.predicateType,
    predicate: args.predicate,
  }));
  vi.mocked(migrationCarrier).mockResolvedValue({
    failures: [],
    plan: EMPTY_PLAN as never,
  });
});

test("a failure of the range rule fails the verdict, is reported in the pattern's place, and yields no statement", async () => {
  vi.mocked(rangePattern).mockReturnValue({
    failures: ["commit bbbbbbb (feat: add the flag): a failure"],
    pattern: undefined,
  });
  const report = await evaluateApp(ranged([first, second]), input);
  expect(report.verdict).toBe("fail");
  expect(report.failures).toEqual([
    "commit bbbbbbb (feat: add the flag): a failure",
  ]);
  expect(statement).not.toHaveBeenCalled();
});

test("the eval result holds the strongest pattern of the range as its one safetyPattern", async () => {
  const report = await evaluateApp(ranged([first, second]), input);
  expect(report.verdict).toBe("pass");
  expect(statement).toHaveBeenCalledWith(
    expect.objectContaining({
      predicate: expect.objectContaining({ safetyPattern: "expand-contract" }),
    }),
  );
});

test("the carrier reads the head commit's own pattern and the paths and new flags of the whole range", async () => {
  await evaluateApp(ranged([first, second]), { ...input, carriesPlan: true });
  expect(safetyTrailer).toHaveBeenCalledWith(await source.headMessage());
  expect(migrationCarrier).toHaveBeenCalledWith(
    expect.objectContaining({
      carries: true,
      pattern: "feature-flagged",
      changedPaths: ["src/app.ts", "flags.yaml"],
      newFlags: ["leads.new-checkout"],
    }),
  );
});

test("the safety-pattern rule alone checks each commit of a range and gives the failures of the range rule", async () => {
  vi.mocked(rangePattern).mockReturnValue({
    failures: ["commit aaaaaaa (feat: add the column): a failure"],
    pattern: undefined,
  });
  const failures = await safetyPatternFailures(ranged([first, second]), {
    identitySource: true,
  });
  expect(failures).toEqual([
    "commit aaaaaaa (feat: add the column): a failure",
  ]);
  expect(vi.mocked(rangePattern).mock.calls[0]?.[1]).toBe(true);
  expect(patternFailures).not.toHaveBeenCalled();
});
