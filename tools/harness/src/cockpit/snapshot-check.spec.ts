import { describe, expect, it } from "vitest";
import { checkSnapshot, unsupportedKeywords } from "./snapshot-check.js";

const SNAPSHOT = {
  schemaVersion: 1,
  observedAt: "2026-12-16T09:00:00Z",
  generatedAt: "2026-12-16T09:00:00Z",
  services: [{ name: "demo", ideas: [], features: [], uptime: {} }],
  plans: [
    {
      service: "demo",
      purpose: "Show the demo cockpit.",
      source: { file: "infra/plans/demo.md", version: "0123456789ab" },
      steps: [
        {
          alias: "step-0",
          title: "Step 0: Add the probe",
          state: "done",
          blockedCause: null,
          replaces: null,
          subjectKey: "demo:planstep:step-0",
          lastChange: null,
          link: null,
          proofLink: null,
        },
      ],
    },
  ],
  changes: [],
};

function snapshotWith(edit: (snapshot: typeof SNAPSHOT) => void): string {
  const snapshot = structuredClone(SNAPSHOT);
  edit(snapshot);
  return JSON.stringify(snapshot);
}

describe("checkSnapshot accepts a snapshot that the contract allows", () => {
  it("accepts a snapshot with one planned service and one done step", () => {
    expect(checkSnapshot(JSON.stringify(SNAPSHOT))).toEqual([]);
  });
});

describe("checkSnapshot refuses what the contract forbids and names the field", () => {
  it("refuses a step title over 80 characters and names its path", () => {
    const text = snapshotWith((snapshot) => {
      snapshot.plans[0]!.steps[0]!.title = "x".repeat(81);
    });

    expect(checkSnapshot(text)).toEqual([
      "$.plans[0].steps[0].title is 81 characters, over the 80-character limit. Shorten it.",
    ]);
  });

  it("refuses a step state outside the five words and lists them", () => {
    const text = snapshotWith((snapshot) => {
      snapshot.plans[0]!.steps[0]!.state = "bogus" as "done";
    });

    expect(checkSnapshot(text)).toEqual([
      '$.plans[0].steps[0].state is "bogus", which is not one of "done", "now", "blocked", "next", "later".',
    ]);
  });

  it("refuses an unknown field in a step and names the field", () => {
    const text = snapshotWith((snapshot) => {
      Object.assign(snapshot.plans[0]!.steps[0]!, { colour: "red" });
    });

    expect(checkSnapshot(text)).toEqual([
      "$.plans[0].steps[0].colour is an unknown field. Remove it; the layout is in tools/harness/src/cockpit/snapshot.schema.json.",
    ]);
  });

  it("refuses a document over 64 KiB before it parses the document", () => {
    expect(checkSnapshot(" ".repeat(65537))).toEqual([
      "The document is 65537 bytes, over the 65536-byte cap (64 KiB). Remove what the layout does not need.",
    ]);
  });

  it("reads every keyword the contract uses, so no rule goes unchecked", () => {
    expect(unsupportedKeywords()).toEqual([]);
  });
});
