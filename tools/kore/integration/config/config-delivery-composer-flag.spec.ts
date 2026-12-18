import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import {
  flagEntry,
  loadRepository,
  requiredFlags,
} from "../../src/config/index.js";
import { rejectionOf, withFeatures } from "./flag-manifest-support.js";

const flag = "config-delivery-composer";
const gate = "render-skips-flag-off";

test("config-delivery-composer requires render-skips-flag-off in the catalog, so activation refuses until that flag is on", async () => {
  const { flags } = await loadRepository("local");
  assert.equal(flagEntry(flags, flag)?.kind, "feature");
  assert.deepEqual(requiredFlags(flags, flag), [gate]);
});

test("the manifest refuses config-delivery-composer on in the local overlay while render-skips-flag-off is off there, naming both flags", async () => {
  const { environment } = await loadRepository("local");
  const message = await rejectionOf(
    await withFeatures("local", { ...environment.features, [flag]: true }),
  );
  assert.ok(
    message.includes(
      "flag config-delivery-composer is on in the local overlay but requires render-skips-flag-off, which is off there",
    ),
    message,
  );
});

test("the flags schema declares requires as an array whose items accept render-skips-flag-off, and a name pattern that accepts config-delivery-composer", async () => {
  const schema: {
    properties: {
      flags: {
        items: {
          properties: {
            requires: { type: string; items: { pattern: string } };
            name: { pattern: string };
          };
        };
      };
    };
  } = JSON.parse(
    await readFile(
      new URL(
        "../../../../infra/catalog/schemas/flags.schema.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const { properties } = schema.properties.flags.items;
  assert.equal(properties.requires.type, "array");
  const pattern = new RegExp(properties.requires.items.pattern);
  assert.equal(pattern.test(gate), true);
  assert.equal(new RegExp(properties.name.pattern).test(flag), true);
});
