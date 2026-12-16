import { describe, expect, it } from "vitest";
import { readPlan } from "./plan-reader.js";
import {
  facts,
  planText,
  ticked,
  unticked,
  url,
} from "./plan-reader-support.js";

describe("readPlan reads a finished step and the steps around the Next line", () => {
  it("reads a step with every item ticked as done", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", ticked(101)),
      facts({ 101: { open: false } }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Step 1: Ship",
        state: "done",
        link: null,
        proofLink: url(101),
        reason: null,
      },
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
      {
        title: "Step 1: Ship",
        state: "now",
        link: url(502),
        proofLink: url(501),
        reason: "unticked",
      },
      {
        title: "Step 2: Show",
        state: "next",
        link: url(503),
        proofLink: null,
        reason: null,
      },
    ]);
  });

  it("does not read a step as unticked while one of its open tickets is still open", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", ticked(601), unticked(602)),
      facts({ 601: { open: false }, 602: { open: true } }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Step 1: Ship",
        state: "later",
        link: url(602),
        proofLink: url(601),
        reason: null,
      },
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
