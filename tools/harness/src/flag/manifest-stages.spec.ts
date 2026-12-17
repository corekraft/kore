import { describe, expect, it } from "vitest";
import { FlagError } from "./overlay.js";
import { parseManifest } from "./manifest.js";

const manifestText = (flags: unknown) => JSON.stringify({ flags }, null, 2);

const FOUR_STAGES = ["named-user", "named-group", "percentage", "all-users"];

const STAGES_MESSAGE =
  "infra/catalog/flags.yaml stages of checkout-cart must list the four stages in order: named-user, named-group, percentage, all-users. Fix it, then rerun.";

const PERCENTAGE_MESSAGE =
  "infra/catalog/flags.yaml maximumPercentage of checkout-cart must be a whole number from 1 to 100. Fix it, then rerun.";

const stagedFlag = (fields: Record<string, unknown>) =>
  manifestText([
    {
      name: "checkout-cart",
      kind: "staged",
      applies: ["vps"],
      ...fields,
    },
  ]);

describe("parseManifest reads the four stages of a staged flag", () => {
  it("reads four stages in order and the maximum percentage, as the manifest states them", () => {
    const text = stagedFlag({
      stages: FOUR_STAGES,
      maximumPercentage: 50,
    });
    expect(parseManifest(text)[0]).toEqual({
      name: "checkout-cart",
      kind: "staged",
      applies: ["vps"],
      requires: [],
      pending: false,
      notApplicable: [],
      source: "file",
      stages: FOUR_STAGES,
      maximumPercentage: 50,
    });
  });

  it("refuses a staged flag with three stages, naming the flag and the four stages", () => {
    const text = stagedFlag({
      stages: ["named-user", "named-group", "percentage"],
      maximumPercentage: 50,
    });
    expect(() => parseManifest(text)).toThrow(new FlagError(STAGES_MESSAGE));
  });

  it("refuses a staged flag that lists canary as a stage", () => {
    const text = stagedFlag({
      stages: ["named-user", "named-group", "canary", "all-users"],
      maximumPercentage: 50,
    });
    expect(() => parseManifest(text)).toThrow(new FlagError(STAGES_MESSAGE));
  });

  it("refuses a staged flag whose four stages are out of order", () => {
    const text = stagedFlag({
      stages: ["named-group", "named-user", "percentage", "all-users"],
      maximumPercentage: 50,
    });
    expect(() => parseManifest(text)).toThrow(new FlagError(STAGES_MESSAGE));
  });

  it("refuses a staged flag with no stages list", () => {
    const text = stagedFlag({ maximumPercentage: 50 });
    expect(() => parseManifest(text)).toThrow(new FlagError(STAGES_MESSAGE));
  });
});

describe("parseManifest refuses a maximum percentage that is not a whole number from 1 to 100", () => {
  it.each([101, 0, 10.5, "50"])(
    "refuses a maximum percentage of %s",
    (maximumPercentage) => {
      const text = stagedFlag({
        stages: FOUR_STAGES,
        maximumPercentage,
      });
      expect(() => parseManifest(text)).toThrow(
        new FlagError(PERCENTAGE_MESSAGE),
      );
    },
  );

  it("refuses a staged flag with no maximum percentage", () => {
    const text = stagedFlag({ stages: FOUR_STAGES });
    expect(() => parseManifest(text)).toThrow(
      new FlagError(PERCENTAGE_MESSAGE),
    );
  });

  it("accepts a maximum percentage of 1 and of 100, the two ends of the range", () => {
    for (const maximumPercentage of [1, 100]) {
      const text = stagedFlag({ stages: FOUR_STAGES, maximumPercentage });
      expect(parseManifest(text)[0]?.maximumPercentage).toBe(maximumPercentage);
    }
  });
});

describe("parseManifest reads no stages for a flag that is not staged", () => {
  it("leaves stages and maximum percentage off a feature flag, so its entry reads as before", () => {
    const text = manifestText([
      { name: "platform-portal", kind: "feature", applies: ["vps"] },
    ]);
    const [entry] = parseManifest(text);
    expect(entry).not.toHaveProperty("stages");
    expect(entry).not.toHaveProperty("maximumPercentage");
  });
});
