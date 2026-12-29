import { beforeEach, expect, test, vi } from "vitest";
import {
  HEAD_TEXT,
  BASE_TEXT,
  base,
  head,
  source,
} from "./app-eval.fixtures.js";
import type { AppCommit, AppSource } from "./app-source.js";
import { parseFlagsManifest } from "./flags-manifest.js";
import { checkPattern } from "./pattern-check.js";
import { PATTERN_CORRECTIONS } from "./pattern-correction.js";
import { rangePattern } from "./range-pattern.js";
import {
  identityTrailer,
  patternFailures,
  safetyTrailer,
} from "./safety-pattern.js";

vi.mock("./flags-manifest.js");
vi.mock("./range-pattern.js");
vi.mock("./safety-pattern.js");

const FIRST_TEXT = "first commit flags.yaml";

const first: AppCommit = {
  sha: "aaaaaaa1111",
  message: "feat: add the column\n\nSafety-pattern: expand-contract\n",
  changedPaths: ["migrations/V4__note.sql"],
  flagsText: FIRST_TEXT,
  parentFlagsText: BASE_TEXT,
};
const second: AppCommit = {
  sha: "bbbbbbb2222",
  message: "feat: add the flag\n\nSafety-pattern: feature-flagged\n",
  changedPaths: ["flags.yaml", "src/checkout.ts"],
  flagsText: HEAD_TEXT,
  parentFlagsText: FIRST_TEXT,
};
const ranged = (commits: AppCommit[]): AppSource => ({
  ...source,
  commits: async () => commits,
});

beforeEach(() => {
  vi.resetAllMocks();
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
});

test("a range of more than one commit hands each commit with its own message, paths and new flags to the range rule", async () => {
  await checkPattern(ranged([first, second]), {}, head, base);
  expect(rangePattern).toHaveBeenCalledWith(
    [
      {
        sha: "aaaaaaa1111",
        message: first.message,
        changedPaths: ["migrations/V4__note.sql"],
        newFlags: [],
      },
      {
        sha: "bbbbbbb2222",
        message: second.message,
        changedPaths: ["flags.yaml", "src/checkout.ts"],
        newFlags: ["leads.new-checkout"],
      },
    ],
    false,
    PATTERN_CORRECTIONS,
  );
  expect(patternFailures).not.toHaveBeenCalled();
});

test("a range of more than one commit reads each commit's new flags from its own parent's manifest", async () => {
  await checkPattern(ranged([first, second]), {}, head, base);
  expect(parseFlagsManifest).toHaveBeenCalledWith(BASE_TEXT);
  expect(parseFlagsManifest).toHaveBeenCalledWith(FIRST_TEXT);
});

test("the range rule gets the identity source input as given", async () => {
  await checkPattern(
    ranged([first, second]),
    { identitySource: true },
    head,
    base,
  );
  expect(vi.mocked(rangePattern).mock.calls[0]?.[1]).toBe(true);
  expect(identityTrailer).not.toHaveBeenCalled();
});

test("a range of one commit is checked as a whole against the head commit, as before", async () => {
  await checkPattern(ranged([second]), {}, head, base);
  expect(rangePattern).not.toHaveBeenCalled();
  expect(patternFailures).toHaveBeenCalledWith({
    pattern: "feature-flagged",
    changedPaths: ["src/app.ts", "flags.yaml"],
    newFlags: ["leads.new-checkout"],
  });
});

test("a range of no commit is checked as a whole against the head commit, as before", async () => {
  await checkPattern(ranged([]), {}, head, base);
  expect(rangePattern).not.toHaveBeenCalled();
  expect(patternFailures).toHaveBeenCalledOnce();
});

test("a flag turn-on that changes nothing of the app is attested as no-behaviour-change", async () => {
  vi.mocked(safetyTrailer).mockReturnValue("activation");
  const checked = await checkPattern(ranged([]), {}, head, base);
  expect(checked.failures).toEqual([]);
  expect(checked.pattern).toBe("no-behaviour-change");
});

test("a flag turn-on at the head leaves the one commit that changes the app judged by its own pattern", async () => {
  vi.mocked(safetyTrailer).mockReturnValue("activation");
  const checked = await checkPattern(ranged([second]), {}, head, base);
  expect(vi.mocked(rangePattern).mock.calls[0]?.[0]).toEqual([
    expect.objectContaining({ sha: "bbbbbbb2222", message: second.message }),
  ]);
  expect(checked.pattern).toBe("expand-contract");
});

test("a range whose only pattern is a flag turn-on is attested as no-behaviour-change", async () => {
  vi.mocked(rangePattern).mockReturnValue({
    failures: [],
    pattern: "activation",
  });
  const checked = await checkPattern(ranged([first, second]), {}, head, base);
  expect(checked.pattern).toBe("no-behaviour-change");
});
