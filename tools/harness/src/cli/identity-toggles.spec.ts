import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TAGGED_TOGGLES } from "./identity-split.js";

const catalog = readFileSync(
  new URL("../../../../infra/catalog/flags.yaml", import.meta.url),
  "utf8",
);

const TOGGLE_KEYS: Record<string, string> = {
  "golden-path-signin": "signin.enabled",
  "golden-path-safety-defaults": "safetyDefaults",
  "autoscaling-defaults": "autoscaling.enabled",
  "golden-path-service-identity": "serviceIdentity",
};

describe("each chart toggle is paired with its flag and a flag the catalog declares", () => {
  it("pairs each flag with the chart value that its toggle sets", () => {
    const pairs = Object.fromEntries(
      TAGGED_TOGGLES.map(({ flag, args }) => [flag, args[1]?.split("=")[0]]),
    );
    expect(pairs).toEqual(TOGGLE_KEYS);
  });

  it.each(TAGGED_TOGGLES.map(({ flag }) => [flag]))(
    "tags %s with a flag the catalog declares",
    (flag) => {
      expect(catalog).toContain(`"name": "${flag}"`);
    },
  );
});
