import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";

test("the environment schema names the proof flag key as a string that must be a flag name, so a value that is not a flag name fails the overlay check", async () => {
  const schema = JSON.parse(
    await readFile(
      new URL("../../../../infra/environments/schema.json", import.meta.url),
      "utf8",
    ),
  ) as {
    properties: {
      goldenPathProofFlag: { type: string; pattern: string };
    };
  };
  assert.deepEqual(schema.properties.goldenPathProofFlag.type, "string");
  assert.equal(
    schema.properties.goldenPathProofFlag.pattern,
    "^[a-z][a-z0-9-]*$",
  );
});
