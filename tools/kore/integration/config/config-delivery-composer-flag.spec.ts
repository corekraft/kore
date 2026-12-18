import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import {
  flagEntry,
  loadRepository,
  requiredFlags,
  schemaErrors,
  type SchemaNode,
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

test("the real flags schema validates the real catalog entry for config-delivery-composer, and rejects a requires name that is not a flag name", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, flag);
  assert.ok(entry, `the catalog declares no flag named ${flag}`);
  const schema: SchemaNode = JSON.parse(
    await readFile(
      new URL(
        "../../../../infra/catalog/schemas/flags.schema.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const itemSchema = schema.properties?.flags?.items;
  assert.ok(itemSchema, "the flags schema has no items schema for flags[]");
  assert.deepEqual(schemaErrors(itemSchema, entry, "flags[]"), []);
  const badName = { ...entry, requires: ["Not A Flag"] };
  assert.notEqual(schemaErrors(itemSchema, badName, "flags[]").length, 0);
});
