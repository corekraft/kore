import { beforeEach, expect, test, vi } from "vitest";
import { HEAD_TEXT, base, head, source } from "./app-eval.fixtures.js";
import { safetyPatternFailures } from "./app-eval.js";
import { checkCandidate } from "./candidate.js";
import { parseFlagsManifest } from "./flags-manifest.js";
import { patternFailures, safetyTrailer } from "./safety-pattern.js";

vi.mock("./attestation.js");
vi.mock("./candidate.js");
vi.mock("./flag-expiry.js");
vi.mock("./flags-manifest.js");
vi.mock("./migration-carrier.js");
vi.mock("./plaintext-scan.js");
vi.mock("./safety-pattern.js");

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseFlagsManifest).mockImplementation((text) =>
    text === HEAD_TEXT
      ? { manifest: head, failures: [] }
      : { manifest: base, failures: [] },
  );
  vi.mocked(safetyTrailer).mockReturnValue("feature-flagged");
  vi.mocked(patternFailures).mockReturnValue([]);
});

test("the safety-pattern rule alone gives the failures of the pattern function and runs no other check", async () => {
  vi.mocked(patternFailures).mockReturnValue(["a pattern failure"]);

  const failures = await safetyPatternFailures(source, {
    identitySource: true,
  });

  expect(failures).toEqual(["a pattern failure"]);
  expect(patternFailures).toHaveBeenCalledWith(
    expect.objectContaining({
      pattern: "feature-flagged",
      changedPaths: await source.changedPaths(),
      identity: { test: undefined, listedCover: false },
    }),
  );
  expect(checkCandidate).not.toHaveBeenCalled();
});
