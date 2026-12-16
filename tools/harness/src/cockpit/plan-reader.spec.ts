import { describe, expect, it } from "vitest";
import { readPlan } from "./plan-reader.js";
import { facts, planText, ticked, unticked } from "./plan-reader-support.js";

describe("readPlan reads a finished step and the steps around the Next line", () => {
  it("reads a step with every item ticked as done", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", ticked(101)),
      facts({ 101: { open: false } }),
    );

    expect(reading.steps).toEqual([
      { title: "Step 1: Ship", state: "done", reason: null },
    ]);
  });

  it("reads the step that holds the Next line as now, and the first open step after it as next", () => {
    const reading = readPlan(
      planText(
        "## Step 1: Read",
        "",
        ticked(101),
        "",
        "## Step 2: Write",
        "",
        "Next: write the states.",
        "",
        unticked(102),
        "",
        "## Step 3: Show",
        "",
        unticked(103),
        "",
        "## Step 4: Ship",
        "",
        unticked(104),
      ),
      facts({
        101: { open: false },
        102: { open: true },
        103: { open: true },
        104: { open: true },
      }),
    );

    expect(reading.steps.map((step) => step.state)).toEqual([
      "done",
      "now",
      "next",
      "later",
    ]);
  });
});

describe("readPlan reads a blocked step", () => {
  it("reads an open step whose items all wait on an open blocker as blocked", () => {
    const reading = readPlan(
      planText(
        "## Step 1: Ship",
        "",
        unticked(201),
        unticked(202),
        "",
        "## Step 2: Show",
        "",
        unticked(203),
      ),
      facts({
        201: { open: true, blockedBy: [205] },
        202: { open: true, blockedBy: [205] },
        203: { open: true },
        205: { open: true },
      }),
    );

    expect(reading.steps.map((step) => step.state)).toEqual([
      "blocked",
      "later",
    ]);
  });

  it("does not read a step as blocked when one open item waits on a closed blocker", () => {
    const reading = readPlan(
      planText(
        "## Step 1: Ship",
        "",
        "Next: finish the reader.",
        "",
        unticked(301),
        unticked(302),
      ),
      facts({
        301: { open: true, blockedBy: [303] },
        302: { open: true },
        303: { open: false },
      }),
    );

    expect(reading.steps.map((step) => step.state)).toEqual(["now"]);
  });

  it("shows a blocked step that holds the Next line as blocked, and the open step after it as next", () => {
    const reading = readPlan(
      planText(
        "## Step 1: Ship",
        "",
        "Next: finish the reader.",
        "",
        unticked(401),
        "",
        "## Step 2: Show",
        "",
        unticked(403),
      ),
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
});

describe("readPlan reads a step whose tickets are closed but whose items are not ticked", () => {
  it("reads it as now, with the reason unticked, and the next open step as next", () => {
    const reading = readPlan(
      planText(
        "## Step 1: Ship",
        "",
        ticked(501),
        unticked(502),
        "",
        "## Step 2: Show",
        "",
        unticked(503),
      ),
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

  it("does not read a step as unticked while one of its open tickets is still open", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", ticked(601), unticked(602)),
      facts({ 601: { open: false }, 602: { open: true } }),
    );

    expect(reading.steps).toEqual([
      { title: "Step 1: Ship", state: "later", reason: null },
    ]);
  });

  it("reads no step as now or next when the plan has no Next line and no step with only closed tickets", () => {
    const reading = readPlan(
      planText(
        "## Step 1: Ship",
        "",
        unticked(701),
        "",
        "## Step 2: Show",
        "",
        unticked(702),
      ),
      facts({ 701: { open: true }, 702: { open: true } }),
    );

    expect(reading.steps.map((step) => step.state)).toEqual(["later", "later"]);
  });
});

describe("readPlan reads a second plan with no code change", () => {
  it("reads a plan written with ### step headings and a Next line", () => {
    const reading = readPlan(
      planText(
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
      ),
      facts({ 902: { open: true }, 903: { open: true }, 904: { open: true } }),
    );

    expect(reading.steps.map((step) => [step.title, step.state])).toEqual([
      ["Step 0: Research", "done"],
      ["Step 1: Snapshot", "now"],
      ["Step 2: View", "next"],
    ]);
  });

  it("skips a section that holds bullets but no checklist item", () => {
    const reading = readPlan(
      planText("## Rules", "", "- No token reaches the browser."),
      facts({}),
    );

    expect(reading.steps).toEqual([]);
  });
});
