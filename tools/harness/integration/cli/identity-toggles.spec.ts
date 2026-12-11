import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TAGGED_TOGGLES } from "../../src/cli/index.js";

const catalog = readFileSync(
  new URL("../../../../infra/catalog/flags.yaml", import.meta.url),
  "utf8",
);

describe("each tagged chart toggle names a flag the catalog declares", () => {
  it.each(TAGGED_TOGGLES.map(({ flag }) => [flag]))(
    "tags %s with a flag the catalog declares",
    (flag) => {
      expect(catalog).toContain(`"name": "${flag}"`);
    },
  );
});
