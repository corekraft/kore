import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";

test("the environment schema accepts a flag name for goldenPathProofFlag and refuses a name with an underscore", async () => {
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
  const { type, pattern } = schema.properties.goldenPathProofFlag;
  assert.equal(type, "string");
  const flagName = new RegExp(pattern);
  assert.equal(flagName.test("golden-path-databases"), true);
  assert.equal(flagName.test("Golden_Path"), false);
});
