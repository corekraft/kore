import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay, type FlagConstant } from "./hints.js";
import { add, ctx, file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));

const FLAG = "light-path";
const HARNESS_CONSTANT: FlagConstant = { name: "LIGHT_PATH_FLAG", flag: FLAG };

const OFF_IN_VPS: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "vps", features: { [FLAG]: false } },
];

const readsIn = (text: string): ChangedFile =>
  file("tools/harness/src/cli/flow-light-path.ts", [
    [ctx("export {};"), add(text)],
  ]);

describe("hintsFor feature-flagged counts a read through a constant a harness module exports", () => {
  it("accepts a read of the imported constant as the declared flag", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [readsIn("return localFlagOn(context, LIGHT_PATH_FLAG);")],
        OFF_IN_VPS,
        [HARNESS_CONSTANT],
      ),
    ).toEqual({ flags: [], flagPresentAndOff: true, existingFlags: [FLAG] });
  });

  it("is a mismatch when the read names an undeclared constant", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [readsIn("return localFlagOn(context, UNDECLARED_FLAG);")],
        OFF_IN_VPS,
        [HARNESS_CONSTANT],
      ),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });
});
