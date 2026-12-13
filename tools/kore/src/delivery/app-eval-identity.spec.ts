import { beforeEach, expect, test, vi } from "vitest";
import {
  EMPTY_PLAN,
  HEAD_TEXT,
  base,
  digest,
  head,
  source,
  today,
  version,
} from "./app-eval.fixtures.js";
import { evaluateApp } from "./app-eval.js";
import { checkCandidate } from "./candidate.js";
import { expiredFlags, expiryWarnings } from "./flag-expiry.js";
import { parseFlagsManifest } from "./flags-manifest.js";
import { migrationCarrier } from "./migration-carrier.js";
import {
  identityTrailer,
  patternFailures,
  safetyTrailer,
} from "./safety-pattern.js";

vi.mock("./attestation.js");
vi.mock("./candidate.js");
vi.mock("./flag-expiry.js");
vi.mock("./flags-manifest.js");
vi.mock("./migration-carrier.js");
vi.mock("./plaintext-scan.js");
vi.mock("./safety-pattern.js");

const input = { version, digest, published: {}, today };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkCandidate).mockReturnValue({ failures: [], warnings: [] });
  vi.mocked(parseFlagsManifest).mockImplementation((text) =>
    text === HEAD_TEXT
      ? { manifest: head, failures: [] }
      : { manifest: base, failures: [] },
  );
  vi.mocked(safetyTrailer).mockReturnValue("no-behaviour-change");
  vi.mocked(patternFailures).mockReturnValue([]);
  vi.mocked(expiredFlags).mockReturnValue([]);
  vi.mocked(expiryWarnings).mockReturnValue([]);
  vi.mocked(migrationCarrier).mockResolvedValue({
    failures: [],
    plan: EMPTY_PLAN as never,
  });
});

test("without the identity source input, the pattern rule gets no identity and the trailer is not read", async () => {
  await evaluateApp(source, input);
  expect(identityTrailer).not.toHaveBeenCalled();
  expect(vi.mocked(patternFailures).mock.calls[0]?.[0]).not.toHaveProperty(
    "identity",
  );
});

test("with the identity source input, the pattern rule gets the Identity-test trailer of the head commit", async () => {
  vi.mocked(identityTrailer).mockReturnValue("src/scheme.spec.ts");
  await evaluateApp(source, { ...input, identitySource: true });
  expect(identityTrailer).toHaveBeenCalledWith(await source.headMessage());
  expect(patternFailures).toHaveBeenCalledWith(
    expect.objectContaining({ identity: { test: "src/scheme.spec.ts" } }),
  );
});

test("with the identity source input and no trailer, the pattern rule gets an identity with no test", async () => {
  vi.mocked(identityTrailer).mockReturnValue(undefined);
  await evaluateApp(source, { ...input, identitySource: true });
  expect(patternFailures).toHaveBeenCalledWith(
    expect.objectContaining({ identity: { test: undefined } }),
  );
});
