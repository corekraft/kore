import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { appImageComponentNames } from "../../src/images/app-image-lock.js";

test("apps/lanes lists an image, and every image it lists is named as a component the app image lock knows", async () => {
  const root = await findRoot();
  const listed = JSON.parse(
    await readFile(join(root, "apps/lanes/images.json"), "utf8"),
  ) as Array<{ name: string }>;
  expect(
    listed.length,
    "apps/lanes/images.json lists no image. List the Lanes image, named frontend or bff.",
  ).toBeGreaterThan(0);
  const unknown = listed
    .map((image) => image.name)
    .filter(
      (name) => !(appImageComponentNames as readonly string[]).includes(name),
    );

  expect(
    unknown,
    `apps/lanes/images.json names ${unknown.join(", ")}, which the app image lock does not know. Name each image frontend or bff, the components the lock knows.`,
  ).toEqual([]);
});
