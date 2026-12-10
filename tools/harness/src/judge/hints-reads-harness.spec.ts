import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { readsFlag, type FlagConstant } from "./hints-reads.js";
import { allQuiet, testSupport } from "./source-kind.js";

vi.mock("./source-kind.js", () => ({
  allQuiet: vi.fn(),
  testSupport: vi.fn(),
}));

const PATH = "tools/harness/src/cli/flow-light-path.ts";

const CONSTANTS: FlagConstant[] = [{ name: "LIGHT", flag: "light-path" }];

const source = (...added: string[]): ChangedFile => ({
  path: PATH,
  previousPath: PATH,
  status: "modified",
  deleted: false,
  added,
  addedLines: [],
  removed: 0,
  netRemoved: 0,
  after: [],
  trail: [],
});

beforeEach(() => {
  vi.mocked(allQuiet).mockReset().mockReturnValue(false);
  vi.mocked(testSupport).mockReset().mockReturnValue(false);
});

describe("readsFlag counts a read through a harness constant under the name the changed file imports it as", () => {
  it("counts a read of the local name a harness constant is imported under", () => {
    const reads = readsFlag(
      [source("  return localFlagOn(context, LIGHT);")],
      CONSTANTS,
    );
    expect(reads("light-path")).toBe(true);
  });

  it("does not count a read of the exported name when the import renamed it", () => {
    const reads = readsFlag(
      [source("  return localFlagOn(context, LIGHT_PATH_FLAG);")],
      CONSTANTS,
    );
    expect(reads("light-path")).toBe(false);
  });

  it("does not count a read of a name that no constant declares", () => {
    const reads = readsFlag(
      [source("  return localFlagOn(context, UNDECLARED_FLAG);")],
      CONSTANTS,
    );
    expect(reads("light-path")).toBe(false);
  });
});
