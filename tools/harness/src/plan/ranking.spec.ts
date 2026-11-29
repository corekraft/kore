// The product ranking's loader and schema check: a missing file is no ranking, a valid file reads into typed ranks with capabilities inheriting their cross-domain product's rank, and an invalid file fails naming each problem and its fix.
// Docs: infra/plans/18-product-lanes.md

import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  RANKING_PATH,
  RankingError,
  capabilityRank,
  parseRanking,
  productRank,
  readRanking,
  type Ranking,
} from "./ranking.js";
import { fakeDeps, ROOT } from "./plan-support.js";

const FILE = RANKING_PATH;

const enoent = Object.assign(new Error("gone"), { code: "ENOENT" });

const VALID = `{
  "products": {
    "ship-app": { "value": 13, "timeCriticality": "urgent", },
    "rebuild-box": { "value": 8, "timeCriticality": "normal" },
  },
  "capabilities": {
    "push-to-flag": { "value": 5, "timeCriticality": "urgent" },
  },
}`;

/** The ranking a valid text reads to, for the specs that only need one. */
const ranked = (text: string): Ranking => parseRanking(text, FILE);

describe("readRanking", () => {
  it("returns no ranking, and no error, when the ranking file is absent", async () => {
    const deps = fakeDeps();
    vi.mocked(deps.fs.readFile).mockRejectedValue(enoent);
    expect(await readRanking(deps)).toBeNull();
    expect(deps.fs.readFile).toHaveBeenCalledWith(join(ROOT, FILE));
  });

  it("rethrows a read failure that is not a missing file", async () => {
    const deps = fakeDeps();
    vi.mocked(deps.fs.readFile).mockRejectedValue(
      Object.assign(new Error("denied"), { code: "EACCES" }),
    );
    await expect(readRanking(deps)).rejects.toThrow("denied");
  });

  it("reads the ranking file at the repository root and parses it", async () => {
    const deps = fakeDeps();
    vi.mocked(deps.fs.readFile).mockResolvedValue(VALID);
    const ranking = await readRanking(deps);
    expect(ranking).not.toBeNull();
    expect(productRank(ranking as Ranking, "ship-app")).toEqual({
      value: 13,
      timeCriticality: "urgent",
    });
  });

  it("refuses an invalid file with the parser's actionable error", async () => {
    const deps = fakeDeps();
    vi.mocked(deps.fs.readFile).mockResolvedValue(
      `{ "products": { "x": {} } }`,
    );
    await expect(readRanking(deps)).rejects.toThrow(RankingError);
  });
});

describe("parseRanking reads a valid ranking", () => {
  it("accepts the empty ranking, which ranks nothing", () => {
    const ranking = ranked(`{ "products": {}, "capabilities": {} }`);
    expect(productRank(ranking, "ship-app")).toBeUndefined();
    expect(capabilityRank(ranking, "push-to-flag", "ship-app")).toBeUndefined();
  });

  it("reads each product and capability into its value and time-criticality, the value as a number", () => {
    const ranking = ranked(VALID);
    expect(productRank(ranking, "ship-app")).toEqual({
      value: 13,
      timeCriticality: "urgent",
    });
    expect(productRank(ranking, "rebuild-box")).toEqual({
      value: 8,
      timeCriticality: "normal",
    });
    expect(capabilityRank(ranking, "push-to-flag", "ship-app")).toEqual({
      value: 5,
      timeCriticality: "urgent",
    });
  });

  it("accepts the trailing commas Prettier leaves in a flow map", () => {
    expect(() => ranked(VALID)).not.toThrow();
  });
});

describe("parseRanking refuses an invalid ranking", () => {
  it("names each invalid value with the values it may take, all of them in one error", () => {
    const bad = `{
  "products": {
    "ship-app": { "value": 4, "timeCriticality": "soon" },
  },
  "capabilities": {
    "push-to-flag": { "value": "13.0", "timeCriticality": "urgent" },
  },
}`;
    expect(() => ranked(bad)).toThrow(RankingError);
    expect(() => ranked(bad)).toThrow(
      "products.ship-app.value is 4; use one of 1, 2, 3, 5, 8, 13",
    );
    expect(() => ranked(bad)).toThrow(
      "products.ship-app.timeCriticality is soon; use normal (x1) or urgent (x2)",
    );
    expect(() => ranked(bad)).toThrow(
      "capabilities.push-to-flag.value is 13.0; use one of 1, 2, 3, 5, 8, 13",
    );
  });

  it("names a missing field and an unknown field of an entry, with the fix", () => {
    const bad = `{
  "products": {
    "ship-app": { "value": 13 },
    "rebuild-box": { "value": 8, "timeCriticality": "normal", "weight": 2 },
  },
  "capabilities": {},
}`;
    expect(() => ranked(bad)).toThrow(
      "products.ship-app.timeCriticality is missing; use normal (x1) or urgent (x2)",
    );
    expect(() => ranked(bad)).toThrow(
      "products.rebuild-box has an unknown key weight; keep only value and timeCriticality",
    );
  });

  it("names a products map that is not a map, an unknown top-level key and a missing products map", () => {
    const bad = `{ "products": [], "capabilities": {}, "weights": {} }`;
    expect(() => ranked(bad)).toThrow(
      "products must be a map from name to { value, timeCriticality }",
    );
    expect(() => ranked(bad)).toThrow(
      "ranking has an unknown key weights; keep only products and capabilities",
    );
    expect(() => ranked(`{ "capabilities": {} }`)).toThrow(
      `ranking has no products map; add "products": {} (an empty map ranks nothing)`,
    );
  });

  it("refuses text that is not JSON-compatible YAML, names the file and says how to write it", () => {
    const unclosed = `{ "products": { "ship-app": { "value": 13, "timeCriticality": "urgent" } `;
    expect(() => ranked(unclosed)).toThrow(RankingError);
    expect(() => ranked(unclosed)).toThrow(FILE);
    expect(() => ranked(unclosed)).toThrow("JSON-compatible YAML");
  });
});

describe("capability rank inheritance", () => {
  it("returns a capability's own entry over its product's rank", () => {
    const ranking = ranked(
      `{
  "products": { "ship-app": { "value": 13, "timeCriticality": "urgent" } },
  "capabilities": { "push-to-flag": { "value": 2, "timeCriticality": "normal" } },
}`,
    );
    expect(capabilityRank(ranking, "push-to-flag", "ship-app")).toEqual({
      value: 2,
      timeCriticality: "normal",
    });
  });

  it("inherits the product's value and time-criticality when the capability has no entry", () => {
    expect(capabilityRank(ranked(VALID), "kb-check", "ship-app")).toEqual({
      value: 13,
      timeCriticality: "urgent",
    });
  });

  it("returns no rank for a capability whose product is unranked and that has no entry", () => {
    expect(
      capabilityRank(ranked(VALID), "kb-check", "unranked-product"),
    ).toBeUndefined();
  });

  it("never gives a product the rank of a capability of the same name", () => {
    expect(productRank(ranked(VALID), "push-to-flag")).toBeUndefined();
  });
});
