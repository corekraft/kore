import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { OWN_TARGET_DOCUMENT } from "./own-target-refusal.js";

const REPOSITORY_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

test("the document named in a refusal exists in the repository, so the reader finds why the refusal stands", () => {
  expect(existsSync(resolve(REPOSITORY_ROOT, OWN_TARGET_DOCUMENT))).toBe(true);
});
