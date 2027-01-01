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
      facts({ 101: { state: "completed" } }),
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
      facts({
        102: { state: "open" },
        103: { state: "open" },
        104: { state: "open" },
      }),
    );

    expect(reading.steps.map((step) => step.state)).toEqual([
      "now",
      "next",
      "later",
    ]);
  });
});

describe("readPlan reads a closed completed ticket as done under an open box", () => {
  it("reads a step as done when its ticket is closed as completed and its box is open", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", unticked(102)),
      facts({ 102: { state: "completed" } }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Ship",
        state: "done",
        link: null,
        proofLink: url(102),
        reason: null,
      },
    ]);
  });
});

describe("readPlan reads a closed not-planned or open ticket as not done under any box", () => {
  it("reads a step as not done when its ticket is closed as not planned and its box is open", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", unticked(103)),
      facts({ 103: { state: "not_planned" } }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Ship",
        state: "later",
        link: url(103),
        proofLink: null,
        reason: null,
      },
    ]);
  });

  it("reads a step as not done when its ticket is closed as not planned and its box is ticked", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", ticked(104)),
      facts({ 104: { state: "not_planned" } }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Ship",
        state: "later",
        link: url(104),
        proofLink: null,
        reason: null,
      },
    ]);
  });

  it("reads a step as not done when its ticket is open and its box is ticked", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", ticked(105)),
      facts({ 105: { state: "open" } }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Ship",
        state: "later",
        link: url(105),
        proofLink: null,
        reason: null,
      },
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
        201: { state: "open", blockedBy: [205] },
        202: { state: "open", blockedBy: [205] },
        203: { state: "open" },
        205: { state: "open" },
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

describe("readPlan reads a step with both ticked and open tickets", () => {
  it("reads the step as later with the first open item as its link and the first done item as its proof", () => {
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
        501: { state: "completed" },
        502: { state: "completed" },
        503: { state: "open" },
      }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Ship",
        state: "done",
        link: null,
        proofLink: url(501),
        reason: null,
      },
      {
        title: "Show",
        state: "later",
        link: url(503),
        proofLink: null,
        reason: null,
      },
    ]);
  });

  it("reads a step as later while one of its tickets is still open", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", ticked(601), unticked(602)),
      facts({ 601: { state: "completed" }, 602: { state: "open" } }),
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
      facts({ 701: { state: "completed" } }),
    );

    expect(reading.steps.map((step) => step.title)).toEqual([
      "Research And Decisions, Done First",
    ]);
  });

  it("keeps the title of a heading that has no Step N prefix", () => {
    const reading = readPlan(
      planText("## Research And Decisions", "", ticked(702)),
      facts({ 702: { state: "completed" } }),
    );

    expect(reading.steps.map((step) => step.title)).toEqual([
      "Research And Decisions",
    ]);
  });
});
