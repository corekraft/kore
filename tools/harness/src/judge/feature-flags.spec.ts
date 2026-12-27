import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import type { BaseOverlay, FlagConstant } from "./hints.js";
import { existingFlags } from "./feature-flags.js";
import { NO_OVERLAY_EDIT } from "./overlay-edit.js";
import { add, ctx, file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));

const GATEWAY = "gateway";
const CATALOG: FlagConstant[] = [{ name: "GATEWAY", flag: GATEWAY }];

const source = (text: string): ChangedFile =>
  file("tools/kore/src/cockpit/screen.ts", [[ctx("export {};"), add(text)]]);

const overlay = (
  environment: string,
  features: Record<string, unknown> | null,
): BaseOverlay => ({ environment, features });

const read = (
  files: ChangedFile[],
  overlays: BaseOverlay[],
  constants: FlagConstant[] = CATALOG,
) => existingFlags(files, overlays, constants, NO_OVERLAY_EDIT, false);

describe("existingFlags returns a catalog flag the code reads that every overlay declares off", () => {
  it("returns the catalog flag the source reads through its constant", () => {
    expect(
      read(
        [source("if (features.isEnabled(GATEWAY)) {")],
        [overlay("vps", { [GATEWAY]: false })],
      ),
    ).toEqual([GATEWAY]);
  });

  it("returns nothing when a declared flag the code reads is on in one overlay", () => {
    expect(
      read(
        [source("if (features.isEnabled(GATEWAY)) {")],
        [
          overlay("nonprod", { [GATEWAY]: true }),
          overlay("vps", { [GATEWAY]: false }),
        ],
      ),
    ).toEqual([]);
  });
});

describe("existingFlags returns nothing for a flag the catalog or the overlays do not declare", () => {
  it("returns nothing when the source reads a constant the catalog does not hold", () => {
    expect(
      read(
        [source("if (features.isEnabled(GATEWAY)) {")],
        [overlay("vps", { [GATEWAY]: false })],
        [],
      ),
    ).toEqual([]);
  });

  it("returns nothing when no overlay declares the flag the source reads", () => {
    expect(
      read(
        [source("if (features.isEnabled(GATEWAY)) {")],
        [overlay("vps", { "another-flag": false })],
      ),
    ).toEqual([]);
  });

  it("returns nothing when there are no overlays to read", () => {
    expect(read([source("if (features.isEnabled(GATEWAY)) {")], [])).toEqual(
      [],
    );
  });

  it("returns nothing when an overlay cannot be read", () => {
    expect(
      read(
        [source("if (features.isEnabled(GATEWAY)) {")],
        [overlay("vps", null), overlay("nonprod", { [GATEWAY]: false })],
      ),
    ).toEqual([]);
  });
});
