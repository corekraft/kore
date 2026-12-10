import { describe, expect, it } from "vitest";
import { withRetiredMark } from "./retire-mark.js";

const MANIFEST = `${JSON.stringify(
  {
    flags: [
      {
        name: "loop-owner-stop",
        kind: "harness",
        applies: ["local"],
        requires: ["other-flag"],
      },
      { name: "other-flag", kind: "harness", applies: ["local"] },
    ],
  },
  null,
  2,
)}\n`;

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

function entriesOf(text: string): Record<string, unknown>[] {
  const document: unknown = JSON.parse(text);
  if (
    typeof document !== "object" ||
    document === null ||
    !("flags" in document) ||
    !Array.isArray(document.flags)
  ) {
    throw new Error("the manifest has no flags list");
  }
  return document.flags;
}

describe("withRetiredMark", () => {
  it("marks the flag's entry retired and drops its requires", () => {
    const entry = entriesOf(withRetiredMark(MANIFEST, "loop-owner-stop"))[0];

    expect(entry?.["retired"]).toBe(true);
    expect(entry).not.toHaveProperty("requires");
  });

  it("keeps every other entry as it was", () => {
    const entries = entriesOf(withRetiredMark(MANIFEST, "loop-owner-stop"));

    expect(entries.map((entry) => entry["name"])).toEqual([
      "loop-owner-stop",
      "other-flag",
    ]);
    expect(entries[1]).not.toHaveProperty("retired");
  });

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

  it("sets an existing retired key to true, without writing a second one", () => {
    const text = ONE_LINE_CATALOG_WITH_RETIRED_ENTRY.replace(
      '"retired": true',
      '"retired": false',
    );

    expect(withRetiredMark(text, "loop-owner-stop")).toBe(
      ONE_LINE_CATALOG_WITH_RETIRED_ENTRY,
    );
  });

  it("drops requires from the first position without touching the members after it", () => {
    expect(withRetiredMark(REQUIRES_FIRST_CATALOG, "loop-owner-stop")).toBe(
      REQUIRES_FIRST_CATALOG_RETIRED,
    );
  });

  it("refuses a flag the manifest does not declare, and names it", () => {
    expect(() => withRetiredMark(MANIFEST, "missing-flag")).toThrow(
      "does not declare missing-flag",
    );
  });

  it("refuses a manifest with no flags list, and says so", () => {
    expect(() => withRetiredMark("{}\n", "loop-owner-stop")).toThrow(
      "must declare a flags list",
    );
  });
});
