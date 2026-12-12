import { describe, expect, it } from "vitest";
import {
  compareOutsideValues,
  featuresOf,
  strictFeaturesOf,
} from "./overlay-features.js";

const BASE =
  '{"name": "vps", "nodeCount": 1, "kubeContext": "kore-vps", "registry": {"address": "10.0.0.1:5000"}, "features": {"prometheus-disk-alerts": false}, "componentValues": {"otel-collector": ["values/otel.yaml"]}}';

const withEdit = (edit: Record<string, unknown>): string =>
  JSON.stringify({ ...JSON.parse(BASE), ...edit });

describe("featuresOf reads the features object of an environment overlay", () => {
  it("reads each flag the overlay declares with its value", () => {
    expect(
      featuresOf('{"features": {"prometheus-disk-alerts": false}}'),
    ).toStrictEqual({ "prometheus-disk-alerts": false });
  });

  it("reads an overlay with no features block as declaring no flags", () => {
    expect(featuresOf('{"name": "vps"}')).toStrictEqual({});
  });

  it("reads no features when the features value is not an object, or the text is not JSON", () => {
    expect(featuresOf('{"features": ["gateway"]}')).toBeNull();
    expect(featuresOf('{"features": {')).toBeNull();
  });

  it("reads no features when no text is given, so the caller cannot tell", () => {
    expect(featuresOf(undefined)).toBeNull();
  });
});

describe("strictFeaturesOf reads no features from an overlay that is not a JSON object", () => {
  it.each([
    ["an empty array", "[]"],
    ["null", "null"],
    ["a JSON string", '"vps"'],
    ["a number", "7"],
    ["a boolean", "true"],
  ])("reads no features when the overlay is %s", (_name, text) => {
    expect(strictFeaturesOf(text)).toBeNull();
  });

  it("reads no features when the text is not JSON, or no text is given", () => {
    expect(strictFeaturesOf('{"features": {')).toBeNull();
    expect(strictFeaturesOf(undefined)).toBeNull();
  });

  it("reads the same features as featuresOf when the overlay is an object", () => {
    for (const text of [
      BASE,
      '{"name": "vps"}',
      '{"features": ["gateway"]}',
      '{"features": {"prometheus-disk-alerts": true}}',
    ]) {
      expect(strictFeaturesOf(text)).toStrictEqual(featuresOf(text));
    }
  });
});

describe("compareOutsideValues says an overlay is the same when nothing outside componentValues changes", () => {
  it("is the same when the overlay text is unchanged", () => {
    expect(compareOutsideValues(BASE, BASE)).toBe("same");
  });

  it("is the same when only the componentValues layers change", () => {
    const head = withEdit({
      componentValues: {
        "otel-collector": ["values/otel.yaml", "values/otel-disk.yaml"],
      },
    });
    expect(compareOutsideValues(BASE, head)).toBe("same");
  });

  it("is the same when only the order of keys changes", () => {
    const reordered =
      '{"name": "vps", "features": {"prometheus-disk-alerts": false}, "registry": {"address": "10.0.0.1:5000"}, "kubeContext": "kore-vps", "nodeCount": 1, "componentValues": {"otel-collector": ["values/otel.yaml"]}}';
    expect(compareOutsideValues(BASE, reordered)).toBe("same");
  });
});

describe("compareOutsideValues says an overlay is different when a value outside componentValues changes", () => {
  it("is different when nodeCount changes", () => {
    expect(compareOutsideValues(BASE, withEdit({ nodeCount: 2 }))).toBe(
      "different",
    );
  });

  it("is different when kubeContext changes", () => {
    expect(
      compareOutsideValues(BASE, withEdit({ kubeContext: "kore-other" })),
    ).toBe("different");
  });

  it("is different when registry changes", () => {
    expect(
      compareOutsideValues(
        BASE,
        withEdit({ registry: { address: "10.0.0.2:5000" } }),
      ),
    ).toBe("different");
  });

  it("is different when a feature flag flips", () => {
    expect(
      compareOutsideValues(
        BASE,
        withEdit({ features: { "prometheus-disk-alerts": true } }),
      ),
    ).toBe("different");
  });

  it("is different when a top-level key is removed", () => {
    const head = JSON.parse(BASE) as Record<string, unknown>;
    delete head["nodeCount"];
    expect(compareOutsideValues(BASE, JSON.stringify(head))).toBe("different");
  });
});

describe("compareOutsideValues cannot tell when an overlay has no readable text", () => {
  it("cannot tell when the base text is missing", () => {
    expect(compareOutsideValues(undefined, BASE)).toBe("unreadable");
  });

  it("cannot tell when the head text is missing", () => {
    expect(compareOutsideValues(BASE, undefined)).toBe("unreadable");
  });

  it("cannot tell when either text is not JSON", () => {
    expect(compareOutsideValues(BASE, "nodeCount: 2")).toBe("unreadable");
    expect(compareOutsideValues("nodeCount: 1", BASE)).toBe("unreadable");
  });

  it("cannot tell when either text is JSON but not an object", () => {
    expect(compareOutsideValues(BASE, "[1, 2]")).toBe("unreadable");
    expect(compareOutsideValues("null", BASE)).toBe("unreadable");
  });
});
