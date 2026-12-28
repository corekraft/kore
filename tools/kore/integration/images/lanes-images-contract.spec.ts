import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { appImageComponentNames } from "../../src/images/index.js";

test("apps/lanes lists the bff image, and every image it lists is named as a component the app image lock knows", async () => {
  const root = await findRoot();
  const listed = JSON.parse(
    await readFile(join(root, "apps/lanes/images.json"), "utf8"),
  ) as Array<{ name: string }>;
  const names = listed.map((image) => image.name);
  expect(
    names,
    "apps/lanes/images.json does not list bff, which the app image lock requires. Name the one image bff; frontend is only an optional second image.",
  ).toContain("bff");
  const unknown = names.filter(
    (name) => !(appImageComponentNames as readonly string[]).includes(name),
  );

  expect(
    unknown,
    `apps/lanes/images.json names ${unknown.join(", ")}, which the app image lock does not know. Name the one image bff; frontend is only an optional second image.`,
  ).toEqual([]);
});
