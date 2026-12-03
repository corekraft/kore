import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";

test("the live persistence spec reads the primary pod without indexing an empty list", async () => {
  const source = await readFile(
    new URL("./platform.database.live.spec.ts", import.meta.url),
    "utf8",
  );

  assert.doesNotMatch(source, /items\[0\]/);
  assert.match(source, /\{range \.items\[\*\]\}/);
});
