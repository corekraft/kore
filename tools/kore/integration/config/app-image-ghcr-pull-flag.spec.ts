import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const flag = "app-image-ghcr-pull";

async function json(path: string) {
  return JSON.parse(await readFile(join(await findRoot(), path), "utf8"));
}

test("the catalog declares app-image-ghcr-pull for nonprod and prod only, needing app-delivery", async () => {
  const catalog = await json("infra/catalog/flags.yaml");
  const entry = catalog.flags.find(
    (candidate: { name: string }) => candidate.name === flag,
  );
  expect(entry).toMatchObject({
    kind: "feature",
    applies: ["nonprod", "prod"],
    requires: ["app-delivery"],
  });
});

test.each([
  ["nonprod", true],
  ["prod", false],
])(
  "the %s overlay names app-image-ghcr-pull and sets it to %s",
  async (environment, on) => {
    const overlay = await json(
      `infra/environments/${environment}/environment.yaml`,
    );
    expect(overlay.features[flag]).toBe(on);
  },
);
