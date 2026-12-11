import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const catalog = readFileSync(
  new URL("../../../../infra/catalog/flags.yaml", import.meta.url),
  "utf8",
);

const TAGGED_FLAGS = [
  "golden-path-signin",
  "golden-path-safety-defaults",
  "autoscaling-defaults",
  "golden-path-service-identity",
];

describe("each tagged chart toggle names a flag the catalog declares", () => {
  it.each(TAGGED_FLAGS.map((flag) => [flag]))(
    "tags %s with a flag the catalog declares",
    (flag) => {
      expect(catalog).toContain(`"name": "${flag}"`);
    },
  );
});
