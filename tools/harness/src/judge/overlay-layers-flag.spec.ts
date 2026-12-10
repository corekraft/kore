import { describe, expect, it } from "vitest";
import { overlayLayersOn } from "./overlay-layers-flag.js";

const FLAG = "judge-overlay-layers";

describe("overlayLayersOn is on only when the local overlay sets the named flag to true", () => {
  it("is on for true and off for false in the local overlay", () => {
    const local = (value: boolean) => [
      { environment: "local", features: { [FLAG]: value } },
    ];
    expect(overlayLayersOn(local(true), FLAG)).toBe(true);
    expect(overlayLayersOn(local(false), FLAG)).toBe(false);
  });

  it("is on for the flag it is given, whichever flag that is", () => {
    expect(
      overlayLayersOn(
        [{ environment: "local", features: { "other-flag": true } }],
        "other-flag",
      ),
    ).toBe(true);
  });

  it("is off when the local overlay sets a flag other than the one named", () => {
    expect(
      overlayLayersOn(
        [{ environment: "local", features: { "other-flag": true } }],
        FLAG,
      ),
    ).toBe(false);
  });

  it("is off when no local overlay is read, whatever the other overlays say", () => {
    expect(
      overlayLayersOn(
        [{ environment: "vps", features: { [FLAG]: true } }],
        FLAG,
      ),
    ).toBe(false);
  });
});
