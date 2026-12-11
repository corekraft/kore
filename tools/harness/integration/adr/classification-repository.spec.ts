import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { CLASSIFICATION, parseClassification } from "../../src/adr/index.js";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

it("the repository's classification lists each ADR number once, in ascending order", () => {
  const text = readFileSync(resolve(repo, CLASSIFICATION), "utf8");
  expect(() => parseClassification(text)).not.toThrow();
});
