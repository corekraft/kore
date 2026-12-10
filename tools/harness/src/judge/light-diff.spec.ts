import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangedFile, TrailLine } from "./diff.js";
import { parseDiff } from "./diff.js";
import { lightSkipReason } from "./light-diff.js";
import {
  classifyLightPath,
  type LightPathFacts,
  type LightPathVerdict,
} from "./light-path.js";

vi.mock("./diff.js", () => ({ parseDiff: vi.fn<() => ChangedFile[]>() }));
vi.mock("./light-path.js", async (original) => ({
  ...(await original<typeof import("./light-path.js")>()),
  classifyLightPath: vi.fn<(facts: LightPathFacts) => LightPathVerdict>(),
}));

const DIFF = "diff --git a/x b/x";
const LOCAL = "infra/environments/local/environment.yaml";
const CATALOG = "infra/catalog/flags.yaml";

const fileOf = (path: string, trail: TrailLine[] = [], previousPath = path) =>
  ({ path, previousPath, trail }) as ChangedFile;
const line = (kind: TrailLine["kind"]) => (text: string) =>
  ({ kind, text, start: false }) as TrailLine;
const added = line("added");
const removed = line("removed");

const checkedFacts = (): LightPathFacts | undefined =>
  vi.mocked(classifyLightPath).mock.calls[0]?.[0];

function checkedFor(file: ChangedFile): LightPathFacts | undefined {
  vi.mocked(parseDiff).mockReturnValue([file]);
  lightSkipReason(DIFF, true, "feature-flagged");
  return checkedFacts();
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseDiff).mockReturnValue([fileOf("tools/harness/src/x.ts")]);
  vi.mocked(classifyLightPath).mockReturnValue({ light: true, reasons: [] });
});

describe("lightSkipReason", () => {
  it("reads nothing while the light-path flag is off", () => {
    expect(lightSkipReason(DIFF, false, "no-behaviour-change")).toBeUndefined();
    expect(parseDiff).not.toHaveBeenCalled();
  });

  it("gives a reason that names the pattern only when the diff is light", () => {
    expect(lightSkipReason(DIFF, true, "feature-flagged")).toContain(
      "`feature-flagged`",
    );
    vi.mocked(classifyLightPath).mockReturnValue({
      light: false,
      reasons: ["protected"],
    });
    expect(lightSkipReason(DIFF, true, "no-behaviour-change")).toBeUndefined();
  });

  it("checks the pattern and both sides of a renamed file, with no loop challenge", () => {
    vi.mocked(parseDiff).mockReturnValue([
      fileOf("tools/new.ts", [], "tools/old.ts"),
    ]);
    lightSkipReason(DIFF, true, "no-behaviour-change");
    expect(checkedFacts()).toMatchObject({
      flagOn: true,
      pattern: "no-behaviour-change",
      changedPaths: ["tools/new.ts", "tools/old.ts"],
      loopChallengeRequested: false,
    });
  });
});

describe("lightSkipReason passes flag values", () => {
  it("passes a changed overlay value as changed", () => {
    expect(
      checkedFor(
        fileOf(LOCAL, [
          removed('      "light-path": true,'),
          added('      "light-path": false,'),
        ]),
      )?.flagValueEdits,
    ).toEqual([
      { file: LOCAL, flag: "light-path", change: "changed", value: false },
    ]);
  });

  it("passes a new flag set to false as added", () => {
    expect(
      checkedFor(fileOf(LOCAL, [added('      "new-flag": false,')]))
        ?.flagValueEdits,
    ).toEqual([
      { file: LOCAL, flag: "new-flag", change: "added", value: false },
    ]);
  });

  it("passes a removed overlay value as removed", () => {
    expect(
      checkedFor(fileOf(LOCAL, [removed('      "old-flag": false,')]))
        ?.flagValueEdits,
    ).toEqual([
      { file: LOCAL, flag: "old-flag", change: "removed", value: false },
    ]);
  });

  it("passes a removed catalog entry by its name as removed", () => {
    expect(
      checkedFor(
        fileOf(CATALOG, [
          removed('      { "name": "old-flag", "kind": "harness" },'),
        ]),
      )?.flagValueEdits,
    ).toEqual([{ file: CATALOG, flag: "old-flag", change: "removed" }]);
  });

  it("does not count a new catalog entry as a flag value", () => {
    expect(
      checkedFor(
        fileOf(CATALOG, [
          added('      { "name": "new-flag", "kind": "harness" },'),
        ]),
      )?.flagValueEdits,
    ).toEqual([]);
  });

  it("ignores flag-looking lines outside the overlays and the catalog", () => {
    expect(
      checkedFor(fileOf("tools/x.ts", [added('      "light-path": true,')]))
        ?.flagValueEdits,
    ).toEqual([]);
  });
});
