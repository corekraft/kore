import { describe, expect, it } from "vitest";
import { withRetiredMark } from "../src/flag/index.js";

const CATALOG = `{
  "$schema": "./schemas/flags.schema.json",
  "flags":
    [
      {
        "name": "agentgateway-mesh-enrollment",
        "kind": "feature",
        "applies": ["local", "vps", "managed-example"]
      },
      {
        "name": "loop-owner-stop",
        "kind": "harness",
        "applies": ["local"],
        "requires":
          [
            "other-flag"
          ]
      },
      { "name": "other-flag", "kind": "harness", "applies": ["local"] }
    ]
}
`;

const CATALOG_WITH_RETIRED_ENTRY = `{
  "$schema": "./schemas/flags.schema.json",
  "flags":
    [
      {
        "name": "agentgateway-mesh-enrollment",
        "kind": "feature",
        "applies": ["local", "vps", "managed-example"]
      },
      {
        "name": "loop-owner-stop",
        "kind": "harness",
        "applies": ["local"],
        "retired": true
      },
      { "name": "other-flag", "kind": "harness", "applies": ["local"] }
    ]
}
`;

const ONE_LINE_CATALOG = `{
  "flags":
    [
      { "name": "loop-owner-stop", "kind": "harness", "applies": ["local"], "requires": ["other-flag"] },
      { "name": "other-flag", "kind": "harness", "applies": ["local"] }
    ]
}
`;

const ONE_LINE_CATALOG_WITH_RETIRED_ENTRY = `{
  "flags":
    [
      { "name": "loop-owner-stop", "kind": "harness", "applies": ["local"], "retired": true },
      { "name": "other-flag", "kind": "harness", "applies": ["local"] }
    ]
}
`;

const REQUIRES_FIRST_CATALOG = `{
  "flags":
    [
      {
        "requires":
          [
            "other-flag"
          ],
        "name": "loop-owner-stop",
        "kind": "harness",
        "applies": ["local"]
      }
    ]
}
`;

const REQUIRES_FIRST_CATALOG_RETIRED = `{
  "flags":
    [
      {
        "name": "loop-owner-stop",
        "kind": "harness",
        "applies": ["local"],
        "retired": true
      }
    ]
}
`;

describe("withRetiredMark on a catalog file", () => {
  it("changes only the lines of the retired flag in a catalog whose entries span several lines", () => {
    expect(withRetiredMark(CATALOG, "loop-owner-stop")).toBe(
      CATALOG_WITH_RETIRED_ENTRY,
    );
  });

  it("changes only the one-line entry of the retired flag, and keeps every other line", () => {
    expect(withRetiredMark(ONE_LINE_CATALOG, "loop-owner-stop")).toBe(
      ONE_LINE_CATALOG_WITH_RETIRED_ENTRY,
    );
  });

  it("reads back as a catalog whose retired entry has retired true and no requires", () => {
    const document = JSON.parse(
      withRetiredMark(CATALOG, "loop-owner-stop"),
    ) as { flags: { name: string }[] };
    const entry = document.flags.find(
      (flag) => flag.name === "loop-owner-stop",
    );

    expect(entry).toMatchObject({ retired: true });
    expect(entry).not.toHaveProperty("requires");
  });

  it("drops requires from the first position without touching the members after it", () => {
    expect(withRetiredMark(REQUIRES_FIRST_CATALOG, "loop-owner-stop")).toBe(
      REQUIRES_FIRST_CATALOG_RETIRED,
    );
  });
});
