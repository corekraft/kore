// The empty ranking example in the repository, read from disk and parsed by the real loader: it is a valid ranking that ranks nothing, so a fresh checkout falls back to bd priority.
// Docs: infra/plans/18-product-lanes.md

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import {
  capabilityRank,
  parseRanking,
  productRank,
} from "../../src/plan/index.js";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const EXAMPLE = "docs/domains/ranking.example.yaml";

test("the empty example parses under the real loader and ranks no product or capability", () => {
  const text = readFileSync(resolve(repo, EXAMPLE), "utf8");
  const ranking = parseRanking(text, EXAMPLE);
  expect(productRank(ranking, "ship-app-push-to-flag-on")).toBeUndefined();
  expect(
    capabilityRank(ranking, "kb-check", "ship-app-push-to-flag-on"),
  ).toBeUndefined();
});
