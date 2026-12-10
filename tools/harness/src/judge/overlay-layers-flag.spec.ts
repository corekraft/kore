import { describe, expect, it } from "vitest";
import { overlayLayersOn } from "./overlay-layers-flag.js";

const FLAG = "judge-overlay-layers";

describe("overlayLayersOn is on only when the local overlay sets judge-overlay-layers to true", () => {
  it("is on for true and off for false in the local overlay", () => {
    const local = (value: boolean) => [
      { environment: "local", features: { [FLAG]: value } },
    ];
    expect(overlayLayersOn(local(true))).toBe(true);
    expect(overlayLayersOn(local(false))).toBe(false);
  });

  it("is off when no local overlay is read, whatever the other overlays say", () => {
    expect(
      overlayLayersOn([{ environment: "vps", features: { [FLAG]: true } }]),
    ).toBe(false);
  });
});
