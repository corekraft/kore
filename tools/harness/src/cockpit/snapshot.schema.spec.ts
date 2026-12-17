import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const contract = JSON.parse(
  readFileSync(new URL("./snapshot.schema.json", import.meta.url), "utf8"),
);

describe("the copy of the snapshot contract", () => {
  it("requires the six top-level fields the publisher sends", () => {
    expect(contract.required).toEqual([
      "schemaVersion",
      "observedAt",
      "generatedAt",
      "services",
      "plans",
      "changes",
    ]);
  });

  it("refuses an unknown top-level field", () => {
    expect(contract.additionalProperties).toBe(false);
  });

  it("caps a document at 64 KiB", () => {
    expect(contract["x-maxFileBytes"]).toBe(65536);
  });
});
