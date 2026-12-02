import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay, type FlagConstant } from "./hints.js";
import { add, ctx, del, file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));

const FLAG = "registry-tag-pruning";
const CONSTANT: FlagConstant = { name: "registryPruneFlag", flag: FLAG };

const base = (
  environment: string,
  features: Record<string, unknown> | null,
): BaseOverlay => ({ environment, features });

const DECLARED_OFF: BaseOverlay[] = [
  base("local", {}),
  base("vps", { [FLAG]: false }),
];

const source = (path: string, text: string): ChangedFile =>
  file(path, [[ctx("export {};"), add(text)]]);

const READS_CONSTANT = source(
  "tools/kore/src/images/registry.ts",
  "if (featureEnabled(environment, registryPruneFlag)) {",
);

describe("hintsFor feature-flagged matches code that reads a declared flag through its exported constant", () => {
  it("accepts added source that uses the constant as a whole identifier", () => {
    expect(
      hintsFor("feature-flagged", [READS_CONSTANT], DECLARED_OFF, [CONSTANT]),
    ).toEqual({
      flags: [],
      flagPresentAndOff: true,
      existingFlags: [FLAG],
    });
  });

  it("is a mismatch when the constant's name appears only inside another identifier", () => {
    const embedded = source(
      "tools/kore/src/images/registry.ts",
      "const note = myregistryPruneFlagged + registryPruneFlagX;",
    );
    expect(
      hintsFor("feature-flagged", [embedded], DECLARED_OFF, [CONSTANT]),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });

  it("is a mismatch when no constants are given, as for a bare identifier", () => {
    expect(hintsFor("feature-flagged", [READS_CONSTANT], DECLARED_OFF)).toEqual(
      { flags: [], flagPresentAndOff: false },
    );
  });

  it("is a mismatch when the constant's flag is on in any overlay", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [READS_CONSTANT],
        [base("local", { [FLAG]: true }), base("vps", { [FLAG]: false })],
        [CONSTANT],
      ),
    ).toMatchObject({ flagPresentAndOff: false });
  });
});

describe("hintsFor feature-flagged refuses a constant read from a removed line, a test or an undeclared flag", () => {
  it("is a mismatch when the constant's flag is declared by no overlay", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [READS_CONSTANT],
        [base("vps", { "another-flag": false })],
        [CONSTANT],
      ),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });

  it("reads the constant only from added lines, so a removed or context line does not count", () => {
    const removed = file("tools/kore/src/images/registry.ts", [
      [ctx("export {};"), del("if (registryPruneFlag) {")],
    ]);
    const context = file("tools/kore/src/images/registry.ts", [
      [ctx("if (registryPruneFlag) {"), add("const x = 1;")],
    ]);
    expect(
      hintsFor("feature-flagged", [removed], DECLARED_OFF, [CONSTANT]),
    ).toEqual({ flags: [], flagPresentAndOff: false });
    expect(
      hintsFor("feature-flagged", [context], DECLARED_OFF, [CONSTANT]),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });

  it("is a mismatch when the constant is used only in test support", () => {
    const onlySupport = [
      source(
        "tools/kore/src/images/registry.spec.ts",
        "expect(registryPruneFlag).toBe(1);",
      ),
      source(
        "tools/kore/src/images/registry-fixtures.ts",
        "const x = registryPruneFlag;",
      ),
      source(
        "tools/kore/src/testing/registry.ts",
        "const x = registryPruneFlag;",
      ),
    ];
    expect(
      hintsFor("feature-flagged", onlySupport, DECLARED_OFF, [CONSTANT]),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });

  it("reads each constant only for the flag it names, so another flag's constant does not match", () => {
    const other: FlagConstant = { name: "otherFlag", flag: "other-flag" };
    expect(
      hintsFor("feature-flagged", [READS_CONSTANT], DECLARED_OFF, [other]),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });
});
