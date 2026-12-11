import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TAGGED_TOGGLES } from "./identity-split.js";

const repo = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");

const delivery = repo("tools/kore/src/platform/golden-path-delivery.ts");
const features = repo("tools/kore/src/config/features.ts");
const catalog = repo("infra/catalog/flags.yaml");

const FLAG_CONSTANT = /^export const (\w+) = "([^"]+)";$/gmu;

function deliveryReads(flag: string): boolean {
  const constants = [...features.matchAll(FLAG_CONSTANT)].filter(
    ([, , value]) => value === flag,
  );
  return (
    delivery.includes(`"${flag}"`) ||
    constants.some(([, name]) => delivery.includes(name ?? ""))
  );
}

describe("each chart toggle carries the flag that kore code reads before it sets the value", () => {
  it.each(TAGGED_TOGGLES.map(({ flag }) => [flag]))(
    "tags %s with a flag the golden-path delivery reads",
    (flag) => {
      expect(deliveryReads(flag)).toBe(true);
    },
  );

  it.each(TAGGED_TOGGLES.map(({ flag }) => [flag]))(
    "tags %s with a flag the catalog declares",
    (flag) => {
      expect(catalog).toContain(`"name": "${flag}"`);
    },
  );

  it("refuses a tag that no kore code reads, so the table cannot name a flag nothing sets", () => {
    expect(deliveryReads("golden-path-made-up")).toBe(false);
  });
});
