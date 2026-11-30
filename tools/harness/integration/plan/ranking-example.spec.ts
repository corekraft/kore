// The ranking text read by the real loader and the real kb flow parser, from the empty example in the repository and from texts written as Prettier leaves them: the example is a valid ranking that ranks nothing, so a fresh checkout falls back to bd priority; a ranking with trailing commas reads, and an invalid one names each problem.
// Docs: infra/plans/18-product-lanes.md

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import {
  RankingError,
  capabilityRank,
  parseRanking,
  productRank,
} from "../../src/plan/index.js";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const EXAMPLE = "docs/domains/ranking.example.yaml";

const RANKED = `{
  "products": {
    "ship-app-push-to-flag-on": { "value": 13, "timeCriticality": "urgent", },
  },
  "capabilities": {
    "push-to-flag": { "value": 5, "timeCriticality": "normal" },
  },
}`;

test("the empty example parses under the real loader and ranks no product or capability", () => {
  const text = readFileSync(resolve(repo, EXAMPLE), "utf8");
  const ranking = parseRanking(text, EXAMPLE);
  expect(productRank(ranking, "ship-app-push-to-flag-on")).toBeUndefined();
  expect(
    capabilityRank(ranking, "kb-check", "ship-app-push-to-flag-on"),
  ).toBeUndefined();
});

test("a ranking with the trailing commas Prettier leaves reads as typed ranks, a capability keeping its own entry", () => {
  const ranking = parseRanking(RANKED, "docs/domains/ranking.yaml");
  expect(productRank(ranking, "ship-app-push-to-flag-on")).toEqual({
    value: 13,
    timeCriticality: "urgent",
  });
  expect(
    capabilityRank(ranking, "push-to-flag", "ship-app-push-to-flag-on"),
  ).toEqual({ value: 5, timeCriticality: "normal" });
});

test("a value outside the scale is named with the values it may take", () => {
  const bad = RANKED.replace(`"value": 13`, `"value": 4`);
  expect(() => parseRanking(bad, "docs/domains/ranking.yaml")).toThrow(
    RankingError,
  );
  expect(() => parseRanking(bad, "docs/domains/ranking.yaml")).toThrow(
    "products.ship-app-push-to-flag-on.value is 4; use one of 1, 2, 3, 5, 8, 13",
  );
});

test("text that is not JSON-compatible YAML is refused, naming the file and the shape it must take", () => {
  const unclosed = `{ "products": { "x": { "value": 1, "timeCriticality": "normal" } `;
  expect(() => parseRanking(unclosed, "docs/domains/ranking.yaml")).toThrow(
    "docs/domains/ranking.yaml is not JSON-compatible YAML",
  );
});
