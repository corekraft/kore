import { describe, expect, it } from "vitest";
import { readPlan, type TicketFacts } from "../src/cockpit/index.js";

const url = (issue: number) =>
  `https://github.com/corekraft/kore/issues/${issue}`;
const ticked = (issue: number) => `- [x] [Shipped work](${url(issue)})`;
const unticked = (issue: number) => `- [ ] [Open work](${url(issue)})`;

function facts(
  entries: Record<number, { open: boolean; blockedBy?: number[] }>,
): TicketFacts {
  return new Map(
    Object.entries(entries).map(([issue, fact]) => [
      url(Number(issue)),
      { open: fact.open, blockedBy: (fact.blockedBy ?? []).map(url) },
    ]),
  );
}

describe("readPlan reads a real plan written with ### step headings", () => {
  it("reads a finished step, the Next step and the open step after it", () => {
    const reading = readPlan(
      [
        "# Plan",
        "",
        "## Purpose",
        "",
        "Mission control for each service. It shows progress.",
        "",
        "## Rules",
        "",
        "- No token reaches the browser.",
        "",
        "## Steps",
        "",
        "### Step 0: Research",
        "",
        ticked(901),
        "",
        "### Step 1: Snapshot",
        "",
        "Next: define the schema.",
        "",
        unticked(902),
        unticked(903),
        "",
        "### Step 2: View",
        "",
        unticked(904),
      ].join("\n"),
      facts({ 902: { open: true }, 903: { open: true }, 904: { open: true } }),
    );

    expect(reading.steps.map((step) => [step.title, step.state])).toEqual([
      ["Step 0: Research", "done"],
      ["Step 1: Snapshot", "now"],
      ["Step 2: View", "next"],
    ]);
  });
});

describe("readPlan reads a real blocked and unticked plan", () => {
  it("shows a blocked Next step as blocked, with the open step after it as next", () => {
    const reading = readPlan(
      [
        "## Step 1: Ship",
        "",
        "Next: finish the reader.",
        "",
        unticked(401),
        "",
        "## Step 2: Show",
        "",
        unticked(403),
      ].join("\n"),
      facts({
        401: { open: true, blockedBy: [402] },
        402: { open: true },
        403: { open: true },
      }),
    );

    expect(reading.steps.map((step) => step.state)).toEqual([
      "blocked",
      "next",
    ]);
  });

  it("reads a step whose tickets are all closed as now, with the reason unticked", () => {
    const reading = readPlan(
      [
        "## Step 1: Ship",
        "",
        ticked(501),
        unticked(502),
        "",
        "## Step 2: Show",
        "",
        unticked(503),
      ].join("\n"),
      facts({
        501: { open: false },
        502: { open: false },
        503: { open: true },
      }),
    );

    expect(reading.steps).toEqual([
      { title: "Step 1: Ship", state: "now", reason: "unticked" },
      { title: "Step 2: Show", state: "next", reason: null },
    ]);
  });
});
