import { beforeEach, expect, test, vi } from "vitest";
import { statement } from "./attestation.js";
import type { AppSource } from "./app-source.js";
import { evaluateApp } from "./app-eval.js";
import { checkCandidate } from "./candidate.js";
import { expiredFlags, expiryWarnings } from "./flag-expiry.js";
import { parseFlagsManifest, type FlagsManifest } from "./flags-manifest.js";
import { migrationCarrier } from "./migration-carrier.js";
import { plaintextFailures } from "./plaintext-scan.js";
import { patternFailures, safetyTrailer } from "./safety-pattern.js";

// The orchestration is the unit: every sibling rule is mocked (ADR 0098), so these tests observe
// what the plaintext scan's input and findings do to the verdict and the eval result.
vi.mock("./attestation.js");
vi.mock("./candidate.js");
vi.mock("./flag-expiry.js");
vi.mock("./flags-manifest.js");
vi.mock("./migration-carrier.js");
vi.mock("./plaintext-scan.js");
vi.mock("./safety-pattern.js");

const digest = `sha256:${"d".repeat(64)}`;
const version = "1.2.3+abc1234";
const today = "2026-11-23";
const manifest: FlagsManifest = { service: "leads", flags: [] };
const source: AppSource = {
  flagsText: async () => "flags",
  baseFlagsText: async () => undefined,
  trackedPaths: async () => ["config.yaml", "flags.yaml"],
  changedPaths: async () => ["flags.yaml"],
  changes: async () => [],
  headText: async () => "",
  headMessage: async () => "feat: add\n\nSafety-pattern: no-behaviour-change\n",
};
const input = { version, digest, published: {}, today };
const scanInput = { runner: { run: vi.fn() }, dir: "/work/leads" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkCandidate).mockReturnValue({ failures: [], warnings: [] });
  vi.mocked(parseFlagsManifest).mockReturnValue({ manifest, failures: [] });
  vi.mocked(safetyTrailer).mockReturnValue("no-behaviour-change");
  vi.mocked(patternFailures).mockReturnValue([]);
  vi.mocked(expiredFlags).mockReturnValue([]);
  vi.mocked(expiryWarnings).mockReturnValue([]);
  vi.mocked(plaintextFailures).mockResolvedValue([]);
  vi.mocked(statement).mockImplementation((args) => ({
    _type: "stub",
    subject: [],
    predicateType: args.predicateType,
    predicate: args.predicate,
  }));
  vi.mocked(migrationCarrier).mockResolvedValue({
    failures: [],
    plan: {
      release: "none",
      migrationsPath: null,
      migrations: [],
      contract: null,
      n1: "not-applicable",
    },
  });
});

test("with the plaintext scan input, each finding fails the candidate after the earlier rules and no statement is built", async () => {
  vi.mocked(patternFailures).mockReturnValue(["pattern failure"]);
  vi.mocked(plaintextFailures).mockResolvedValue([
    "config.yaml:2: plaintext-secret:Stripe",
    "config/secrets.sops.yaml:3: sops-document",
  ]);
  const report = await evaluateApp(source, {
    ...input,
    plaintextScan: scanInput,
  });
  expect(plaintextFailures).toHaveBeenCalledWith(source, scanInput);
  expect(report.verdict).toBe("fail");
  expect(report.failures).toEqual([
    "pattern failure",
    "config.yaml:2: plaintext-secret:Stripe",
    "config/secrets.sops.yaml:3: sops-document",
  ]);
  expect(statement).not.toHaveBeenCalled();
  expect(report).not.toHaveProperty("attestations");
});

test("with the plaintext scan input and no finding, the candidate passes and the eval result lists the scan after the four checks", async () => {
  const report = await evaluateApp(source, {
    ...input,
    plaintextScan: scanInput,
  });
  expect(report.verdict).toBe("pass");
  expect(statement).toHaveBeenCalledWith(
    expect.objectContaining({
      predicate: expect.objectContaining({
        checks: [
          "flags-manifest",
          "safety-pattern",
          "version-reuse",
          "flag-expiry",
          "app-repository-plaintext-scan",
        ],
      }),
    }),
  );
});
