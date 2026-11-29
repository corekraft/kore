// The product ranking's loader and schema check: a missing file is no ranking, a valid ranking reads into typed ranks with capabilities inheriting their cross-domain product's rank, and an invalid one fails naming each problem and its fix. The kb flow parser is mocked, so this spec tests only the ranking's own steps; the real text is read in integration/plan/ranking-example.spec.ts (ADR 0098).
// Docs: infra/plans/18-product-lanes.md

import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlowError, parseFlow, type Flow } from "../kb/index.js";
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

vi.mock("../kb/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../kb/index.js")>()),
  parseFlow: vi.fn(),
}));

const FILE = RANKING_PATH;
const TEXT = "the ranking text, which the mocked parser never reads";
const parse = vi.mocked(parseFlow);

const enoent = Object.assign(new Error("gone"), { code: "ENOENT" });

beforeEach(() => {
  parse.mockReset();
});

/** A flow map with the given entries, as the kb flow parser returns one. */
const map = (entries: Record<string, Flow>): Map<string, Flow> =>
  new Map(Object.entries(entries));

/** One entry's value and time-criticality, as the flow parser returns it. */
const rank = (value: string, timeCriticality: string): Map<string, Flow> =>
  map({ value, timeCriticality });

/** A ranking document with its products and capabilities maps. */
const document = (
  products: Record<string, Flow>,
  capabilities: Record<string, Flow>,
): Map<string, Flow> =>
  map({ products: map(products), capabilities: map(capabilities) });

/** The ranking the parser reads from `flow`, which the mocked parser returns once. */
function ranked(flow: Flow): Ranking {
  parse.mockReturnValueOnce(flow);
  return parseRanking(TEXT, FILE);
}

/** The message of the RankingError that `act` throws; any other error is rethrown. */
function refusalFrom(act: () => unknown): string {
  try {
    act();
  } catch (error) {
    if (error instanceof RankingError) {
      return error.message;
    }
    throw error;
  }
  throw new Error("expected the ranking to be refused");
}

/** The message of the error a ranking document is refused with. */
const refusalOf = (flow: Flow): string => refusalFrom(() => ranked(flow));

const VALID = document(
  {
    "ship-app": rank("13", "urgent"),
    "rebuild-box": rank("8", "normal"),
  },
  { "push-to-flag": rank("5", "urgent") },
);

describe("readRanking", () => {
  it("returns no ranking, and no error, when the ranking file is absent", async () => {
    const deps = fakeDeps();
    vi.mocked(deps.fs.readFile).mockRejectedValue(enoent);
    expect(await readRanking(deps)).toBeNull();
    expect(deps.fs.readFile).toHaveBeenCalledWith(join(ROOT, FILE));
    expect(parse).not.toHaveBeenCalled();
  });

  it("rethrows a read failure that is not a missing file", async () => {
    const deps = fakeDeps();
    vi.mocked(deps.fs.readFile).mockRejectedValue(
      Object.assign(new Error("denied"), { code: "EACCES" }),
    );
    await expect(readRanking(deps)).rejects.toThrow("denied");
  });

  it("reads the ranking file at the repository root and parses its text", async () => {
    const deps = fakeDeps();
    vi.mocked(deps.fs.readFile).mockResolvedValue(TEXT);
    parse.mockReturnValueOnce(VALID);
    const ranking = await readRanking(deps);
    expect(parse).toHaveBeenCalledWith(TEXT);
    if (ranking === null) {
      throw new Error("expected the ranking file to be read");
    }
    expect(productRank(ranking, "ship-app")).toEqual({
      value: 13,
      timeCriticality: "urgent",
    });
  });

  it("refuses an invalid file with the parser's actionable error", async () => {
    const deps = fakeDeps();
    vi.mocked(deps.fs.readFile).mockResolvedValue(TEXT);
    parse.mockReturnValueOnce(map({ products: map({}) }));
    await expect(readRanking(deps)).rejects.toThrow(RankingError);
  });
});

describe("parseRanking reads a valid ranking", () => {
  it("accepts the empty ranking, which ranks nothing", () => {
    const ranking = ranked(document({}, {}));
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
});

describe("parseRanking refuses an invalid ranking", () => {
  it("names each invalid value with the values it may take, all of them in one error", () => {
    const bad = document(
      { "ship-app": rank("4", "soon") },
      { "push-to-flag": rank("13.0", "urgent") },
    );
    expect(refusalOf(bad)).toContain(
      "products.ship-app.value is 4; use one of 1, 2, 3, 5, 8, 13",
    );
    expect(refusalOf(bad)).toContain(
      "products.ship-app.timeCriticality is soon; use normal (x1) or urgent (x2)",
    );
    expect(refusalOf(bad)).toContain(
      "capabilities.push-to-flag.value is 13.0; use one of 1, 2, 3, 5, 8, 13",
    );
  });
});

describe("parseRanking names each problem in an entry", () => {
  it("names a missing field and an unknown field of an entry, with the fix", () => {
    const bad = document(
      {
        "ship-app": map({ value: "13" }),
        "rebuild-box": map({
          value: "8",
          timeCriticality: "normal",
          weight: "2",
        }),
      },
      {},
    );
    expect(refusalOf(bad)).toContain(
      "products.ship-app.timeCriticality is missing; use normal (x1) or urgent (x2)",
    );
    expect(refusalOf(bad)).toContain(
      "products.rebuild-box has an unknown key weight; keep only value and timeCriticality",
    );
  });

  it("names a products value that is not a map, and an unknown top-level key", () => {
    const bad = map({
      products: [],
      capabilities: map({}),
      weights: map({}),
    });
    expect(refusalOf(bad)).toContain(
      "products must be a map from name to { value, timeCriticality }",
    );
    expect(refusalOf(bad)).toContain(
      "ranking has an unknown key weights; keep only products and capabilities",
    );
  });

  it("names a missing products map, with the empty form that fixes it", () => {
    expect(refusalOf(map({ capabilities: map({}) }))).toContain(
      `ranking has no products map; add "products": {} (an empty map ranks nothing)`,
    );
  });

  it("refuses a document that is not one map", () => {
    expect(refusalOf("13")).toContain("ranking must be one map");
  });
});

describe("parseRanking refuses malformed text", () => {
  it("refuses text that is not JSON-compatible YAML, names the file and says how to write it", () => {
    parse.mockImplementationOnce(() => {
      throw new FlowError("the map is not closed");
    });
    const message = refusalFrom(() => parseRanking(TEXT, FILE));
    expect(message).toContain(FILE);
    expect(message).toContain("JSON-compatible YAML");
    expect(message).toContain("the map is not closed");
  });
});

describe("capability rank inheritance", () => {
  it("returns a capability's own entry over its product's rank", () => {
    const ranking = ranked(
      document(
        { "ship-app": rank("13", "urgent") },
        { "push-to-flag": rank("2", "normal") },
      ),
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
