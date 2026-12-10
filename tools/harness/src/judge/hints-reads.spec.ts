import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { readsFlag, type FlagConstant } from "./hints-reads.js";
import { allQuiet, testSupport } from "./source-kind.js";

vi.mock("./source-kind.js", () => ({
  allQuiet: vi.fn(),
  testSupport: vi.fn(),
}));

const PATH = "tools/harness/src/judge/flags.ts";

const CONSTANTS: FlagConstant[] = [{ name: "JUDGE_FLAG", flag: "judge-flag" }];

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

describe("readsFlag reports a flag that an added source line reads", () => {
  it("counts a read that names a flag constant", () => {
    const reads = readsFlag([source("  const on = JUDGE_FLAG;")], CONSTANTS);
    expect(reads("judge-flag")).toBe(true);
  });

  it("counts a read through a harness constant under the local name the changed file imports it as", () => {
    const aliased = [{ name: "LIGHT", flag: "light-path" }];
    const reads = readsFlag(
      [source("  return localFlagOn(context, LIGHT);")],
      aliased,
    );
    expect(reads("light-path")).toBe(true);
  });

  it("counts a read through a quoted flag name", () => {
    const reads = readsFlag(
      [source('  await localFlagOn(fs, root, "judge-flag");')],
      CONSTANTS,
    );
    expect(reads("judge-flag")).toBe(true);
  });

  it("finds no read in a line that names neither the constant nor the flag", () => {
    const reads = readsFlag([source("  const total = count + 1;")], CONSTANTS);
    expect(reads("judge-flag")).toBe(false);
  });

  it("counts a lone service name line as a read", () => {
    const reads = readsFlag([source("  JUDGE_FLAG")], CONSTANTS);
    expect(reads("judge-flag")).toBe(true);
  });
});

describe("readsFlag skips a lone service name line only when asked to", () => {
  it("counts a lone service name line when the skip is off", () => {
    const reads = readsFlag(
      [source('  service: "judge-flag",')],
      CONSTANTS,
      false,
    );
    expect(reads("judge-flag")).toBe(true);
  });

  it("does not count a lone service name line when the skip is on", () => {
    const reads = readsFlag(
      [source('  service: "judge-flag",')],
      CONSTANTS,
      true,
    );
    expect(reads("judge-flag")).toBe(false);
  });

  it("still counts a constant on a line when the skip is on", () => {
    const reads = readsFlag([source("  JUDGE_FLAG")], CONSTANTS, true);
    expect(reads("judge-flag")).toBe(true);
  });
});
