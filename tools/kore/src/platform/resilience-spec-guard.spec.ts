import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";

test("the live resilience spec checks only the components enabled in the environment", async () => {
  const source = await readFile(
    new URL("./resilience.live.spec.ts", import.meta.url),
    "utf8",
  );

  assert.match(source, /enabledComponents\(repository\)/);
  assert.doesNotMatch(source, /catalog\.components\.map\(/);
});
