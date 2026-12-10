import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import {
  EXCLUSION_FIELDS,
  EXCLUSION_REASONS,
  EXCLUSIONS_PATH,
  loadCanaryExclusions,
  parseCanaryExclusions,
} from "./exclusions.js";

const WINDOW = {
  start: "2026-12-06T10:15Z",
  end: "2026-12-06T11:15Z",
  reason: "maintenance-window",
  note: "Planned node upgrade.",
};

const SCHEMA = JSON.parse(
  readFileSync(
    join(
      import.meta.dirname,
      "../../../../infra/catalog/schemas/canary-exclusions.schema.json",
    ),
    "utf8",
  ),
) as {
  items: {
    required: string[];
    additionalProperties: boolean;
    properties: Record<string, { enum?: string[] }>;
  };
};

function fileHolding(text: string) {
  return {
    readFile: vi.fn().mockResolvedValue(text),
  } as unknown as Pick<FileSystem, "readFile">;
}

function refusalOf(text: string): string {
  try {
    parseCanaryExclusions(text);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected the exclusions to be refused");
}

describe("parseCanaryExclusions", () => {
  it("loads an empty list as no item", () => {
    expect(parseCanaryExclusions("[]")).toEqual([]);
  });

  it("loads an item with its four fields as written", () => {
    expect(parseCanaryExclusions(JSON.stringify([WINDOW]))).toEqual([WINDOW]);
  });

  it("accepts an item whose end is the same minute as its start", () => {
    const item = { ...WINDOW, end: WINDOW.start };
    expect(parseCanaryExclusions(JSON.stringify([item]))).toEqual([item]);
  });

  it("refuses an item whose reason is not one of the two reasons, and names the index and the field", () => {
    const message = refusalOf(
      JSON.stringify([{ ...WINDOW, reason: "holiday" }]),
    );
    expect(message).toContain("exclusions[0].reason");
    expect(message).toContain("holiday");
    expect(message).toContain("maintenance-window, documented-outage");
  });

  it("refuses an item whose end is before its start, and names both fields", () => {
    const message = refusalOf(
      JSON.stringify([
        { ...WINDOW, start: "2026-12-06T11:15Z", end: "2026-12-06T10:15Z" },
      ]),
    );
    expect(message).toContain("exclusions[0]");
    expect(message).toContain("end");
    expect(message).toContain("start");
  });

  it("refuses an item with an unknown field, and names the field", () => {
    const message = refusalOf(
      JSON.stringify([{ ...WINDOW, owner: "platform" }]),
    );
    expect(message).toContain("exclusions[0]");
    expect(message).toContain('"owner"');
  });

  it("refuses an item with a missing field, and names the field", () => {
    const message = refusalOf(
      JSON.stringify([
        { start: WINDOW.start, end: WINDOW.end, reason: WINDOW.reason },
      ]),
    );
    expect(message).toContain("exclusions[0].note");
    expect(message).toContain("is missing");
  });

  it("refuses a minute that is not a real UTC minute, and names the field", () => {
    const message = refusalOf(
      JSON.stringify([{ ...WINDOW, start: "2026-02-30T10:15Z" }]),
    );
    expect(message).toContain("exclusions[0].start");
    expect(message).toContain("2026-02-30T10:15Z");
  });

  it("refuses a file that is not valid JSON, and names the file", () => {
    expect(refusalOf("[")).toContain(EXCLUSIONS_PATH);
  });

  it("refuses a file that holds an object rather than a list", () => {
    expect(refusalOf("{}")).toContain("must hold a JSON list");
  });
});

describe("loadCanaryExclusions", () => {
  it("reads the exclusions file under the repository root and loads its items", async () => {
    const fs = fileHolding(JSON.stringify([WINDOW]));
    const items = await loadCanaryExclusions(fs, "/repo");
    expect(fs.readFile).toHaveBeenCalledWith(`/repo/${EXCLUSIONS_PATH}`);
    expect(items).toEqual([WINDOW]);
  });
});

describe("the exclusions schema file", () => {
  it("requires exactly the fields the loader checks, and rejects any other field", () => {
    expect(
      [...SCHEMA.items.required].sort((a, b) => a.localeCompare(b)),
    ).toEqual([...EXCLUSION_FIELDS].sort((a, b) => a.localeCompare(b)));
    expect(SCHEMA.items.additionalProperties).toBe(false);
  });

  it("lists exactly the reasons the loader accepts", () => {
    expect(SCHEMA.items.properties["reason"]?.enum).toEqual([
      ...EXCLUSION_REASONS,
    ]);
  });
});
