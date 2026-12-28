import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

test("the environment schema accepts a flag name for goldenPathProofFlag and refuses a name with an underscore", async () => {
  const schema: unknown = JSON.parse(
    await readFile(
      new URL("../../../../infra/environments/schema.json", import.meta.url),
      "utf8",
    ),
  );
  assert.ok(
    isRecord(schema) &&
      isRecord(schema.properties) &&
      isRecord(schema.properties.goldenPathProofFlag),
  );
  const property = schema.properties.goldenPathProofFlag;
  assert.equal(property.type, "string");
  const pattern = property.pattern;
  if (typeof pattern !== "string") {
    assert.fail("goldenPathProofFlag must declare a string pattern");
  }
  const flagName = new RegExp(pattern);
  assert.equal(flagName.test("golden-path-databases"), true);
  assert.equal(flagName.test("Golden_Path"), false);
});
