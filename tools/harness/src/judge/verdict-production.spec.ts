import { describe, expect, it } from "vitest";
import { featureFlaggedMismatch } from "./verdict-production.js";

const OPEN = "https://github.com/corekraft/kore/issues/8895";

const turnOn = {
  flag: "undercurrent.cockpit-screen",
  environment: "prod",
  value: true,
};

describe("featureFlaggedMismatch names the open question for an app flag turn-on in production", () => {
  it("refuses the turn-on, names owner-main and links the open question", () => {
    const reason = featureFlaggedMismatch({
      flagPresentAndOff: false,
      productionAppFlagTurnOns: [turnOn],
    });
    expect(reason).toContain("ask owner-main");
    expect(reason).toContain(OPEN);
    expect(reason).not.toContain("declare activation");
  });

  it("refuses an overlay turn-on with the declare-activation advice", () => {
    const reason = featureFlaggedMismatch({
      flagPresentAndOff: false,
      productionTurnOns: [turnOn],
    });
    expect(reason).toContain("declare activation");
  });
});

describe("featureFlaggedMismatch refuses an app flag file the check cannot read", () => {
  it("refuses it even when no flag change is readable", () => {
    const reason = featureFlaggedMismatch({
      flagPresentAndOff: true,
      unreadableAppFlagFiles: ["infra/environments/prod/flags/app.json"],
    });
    expect(reason).toContain("cannot read");
    expect(reason).toContain(OPEN);
  });
});

describe("featureFlaggedMismatch passes a turn-off in production", () => {
  it("passes when the flags are all off", () => {
    expect(featureFlaggedMismatch({ flagPresentAndOff: true })).toBeUndefined();
  });
});
