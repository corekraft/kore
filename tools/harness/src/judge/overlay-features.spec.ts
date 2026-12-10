import { describe, expect, it } from "vitest";
import { featuresOf } from "./overlay-features.js";

describe("featuresOf reads the features object of an environment overlay", () => {
  it("reads each flag the overlay declares with its value", () => {
    expect(
      featuresOf('{"features": {"prometheus-disk-alerts": false}}'),
    ).toStrictEqual({ "prometheus-disk-alerts": false });
  });

  it("reads an overlay with no features block as declaring no flags", () => {
    expect(featuresOf('{"name": "vps"}')).toStrictEqual({});
  });

  it("reads no features when the features value is not an object", () => {
    expect(featuresOf('{"features": ["gateway"]}')).toBeNull();
    expect(featuresOf('{"features": null}')).toBeNull();
    expect(featuresOf('{"features": "gateway"}')).toBeNull();
  });

  it("reads no features when the overlay text is not JSON", () => {
    expect(featuresOf('{"features": {')).toBeNull();
  });

  it("reads no features when no text is given, so the caller cannot tell", () => {
    expect(featuresOf(undefined)).toBeNull();
  });
});
