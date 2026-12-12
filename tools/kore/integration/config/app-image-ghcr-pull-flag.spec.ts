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

test.each(["nonprod", "prod"])(
  "the %s overlay names app-image-ghcr-pull and keeps it off",
  async (environment) => {
    const overlay = await json(
      `infra/environments/${environment}/environment.yaml`,
    );
    expect(overlay.features[flag]).toBe(false);
  },
);

test.each(["local", "vps", "managed-example"])(
  "the %s overlay does not name app-image-ghcr-pull",
  async (environment) => {
    const overlay = await json(
      `infra/environments/${environment}/environment.yaml`,
    );
    expect(overlay.features).not.toHaveProperty(flag);
  },
);
