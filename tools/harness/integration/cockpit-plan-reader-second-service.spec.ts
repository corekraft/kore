import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readPlan, type TicketFacts } from "../src/cockpit/index.js";

const harbor = (issue: number) =>
  `https://github.com/corekraft/harbor/issues/${issue}`;

const harborFacts: TicketFacts = new Map([
  [harbor(11), { open: false, blockedBy: [] }],
  [harbor(12), { open: true, blockedBy: [] }],
  [harbor(14), { open: true, blockedBy: [] }],
  [harbor(16), { open: true, blockedBy: [] }],
]);

const READER_FILES = [
  "../src/cockpit/plan-reader.ts",
  "../src/cockpit/plan-reader-support.ts",
  "../src/cockpit/plan-reader.spec.ts",
  "../src/cockpit/plan-reader-links.spec.ts",
  "./cockpit-plan-reader.spec.ts",
];

describe("readPlan reads the plan of a second service as it reads any plan", () => {
  it("reads the purpose and the four steps of a fake service plan, each with its state word", () => {
    const plan = readFileSync(
      new URL("./fixtures/cockpit/harbor-plan.md", import.meta.url),
      "utf8",
    );

    expect(readPlan(plan, harborFacts)).toEqual({
      purpose: "Harbor moves cargo between the depot and the ship.",
      steps: [
        {
          title: "Step 0: Survey",
          state: "done",
          link: null,
          proofLink: harbor(11),
          reason: null,
        },
        {
          title: "Step 1: Manifest",
          state: "now",
          link: harbor(12),
          proofLink: null,
          reason: null,
        },
        {
          title: "Step 2: Dock",
          state: "next",
          link: harbor(14),
          proofLink: null,
          reason: null,
        },
        {
          title: "Step 3: Ship",
          state: "later",
          link: harbor(16),
          proofLink: null,
          reason: null,
        },
      ],
    });
  });

  it("names no service by name in the plan reader or its tests", () => {
    const named = READER_FILES.filter((file) =>
      /undercurrent/i.test(
        readFileSync(new URL(file, import.meta.url), "utf8"),
      ),
    );

    expect(named).toEqual([]);
  });
});
