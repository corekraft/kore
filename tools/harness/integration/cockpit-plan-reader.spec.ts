import { describe, expect, it } from "vitest";
import { readPlan, type TicketFacts } from "../src/cockpit/index.js";

const url = (issue: number) =>
  `https://github.com/corekraft/kore/issues/${issue}`;
const ticked = (issue: number) => `- [x] [Shipped work](${url(issue)})`;
const unticked = (issue: number) => `- [ ] [Open work](${url(issue)})`;

type TicketState = "open" | "completed" | "not_planned";

function facts(
  entries: Record<number, { state: TicketState; blockedBy?: number[] }>,
): TicketFacts {
  return new Map(
    Object.entries(entries).map(([issue, fact]) => [
      url(Number(issue)),
      {
        state: fact.state,
        blockedBy: (fact.blockedBy ?? []).map(url),
      },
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
      facts({
        901: { state: "completed" },
        902: { state: "open" },
        903: { state: "open" },
        904: { state: "open" },
      }),
    );

    expect(reading.steps.map((step) => [step.title, step.state])).toEqual([
      ["Research", "done"],
      ["Snapshot", "now"],
      ["View", "next"],
    ]);
  });

  it("reads a closed completed ticket with an open box as done, and a closed not-planned ticket as not done", () => {
    const reading = readPlan(
      [
        "## Step 1: Ship",
        "",
        unticked(911),
        "",
        "## Step 2: Drop",
        "",
        ticked(912),
      ].join("\n"),
      facts({ 911: { state: "completed" }, 912: { state: "not_planned" } }),
    );

    expect(reading.steps.map((step) => [step.title, step.state])).toEqual([
      ["Ship", "done"],
      ["Drop", "later"],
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
        401: { state: "open", blockedBy: [402] },
        402: { state: "open" },
        403: { state: "open" },
      }),
    );

    expect(reading.steps.map((step) => step.state)).toEqual([
      "blocked",
      "next",
    ]);
  });
});
