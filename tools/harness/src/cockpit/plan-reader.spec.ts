import { describe, expect, it, vi } from "vitest";
import { readPlan } from "./plan-reader.js";
import {
  facts,
  planText,
  ticked,
  unticked,
  url,
} from "./plan-reader-support.js";

vi.mock("../plan/index.js", () => ({
  listItemSpans: (text: string) =>
    text
      .split("\n")
      .filter((line) => line.startsWith("- "))
      .map((line) => ({ heading: "", text: line, line: 0, end: 1 })),
  nextBlocks: (text: string) =>
    text
      .split("\n")
      .filter((line) => line.startsWith("Next:"))
      .map((line) => ({ step: "", text: line, line: 0, end: 1 })),
}));

describe("readPlan gives each step one state word", () => {
  it("reads a step with every item ticked as done", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", ticked(101)),
      facts({ 101: { open: false } }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Ship",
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
        "Next: write the states.",
        "",
        unticked(102),
        "",
        "## Step 2: Show",
        "",
        unticked(103),
        "",
        "## Step 3: Ship",
        "",
        unticked(104),
      ),
      facts({ 102: { open: true }, 103: { open: true }, 104: { open: true } }),
    );

    expect(reading.steps.map((step) => step.state)).toEqual([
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
        title: "Ship",
        state: "now",
        link: url(502),
        proofLink: url(501),
        reason: "unticked",
      },
      {
        title: "Show",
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
        title: "Ship",
        state: "later",
        link: url(602),
        proofLink: url(601),
        reason: null,
      },
    ]);
  });
});

describe("readPlan skips a section with no checklist item", () => {
  it("returns no step for a section that holds bullets only", () => {
    const reading = readPlan(
      planText("## Rules", "", "- No token reaches the browser."),
      facts({}),
    );

    expect(reading.steps).toEqual([]);
  });
});

describe("readPlan drops the leading Step N prefix from a step title", () => {
  it("reads the heading Step 0: Research And Decisions, Done First as the title Research And Decisions, Done First", () => {
    const reading = readPlan(
      planText(
        "## Step 0: Research And Decisions, Done First",
        "",
        ticked(701),
      ),
      facts({ 701: { open: false } }),
    );

    expect(reading.steps.map((step) => step.title)).toEqual([
      "Research And Decisions, Done First",
    ]);
  });

  it("keeps the title of a heading that has no Step N prefix", () => {
    const reading = readPlan(
      planText("## Research And Decisions", "", ticked(702)),
      facts({ 702: { open: false } }),
    );

    expect(reading.steps.map((step) => step.title)).toEqual([
      "Research And Decisions",
    ]);
  });
});
