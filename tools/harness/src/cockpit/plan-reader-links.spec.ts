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

describe("readPlan takes the links of each step", () => {
  it("takes the link of the first open item and the link of the first ticked item as proof", () => {
    const reading = readPlan(
      planText(
        "## Step 1: Ship",
        "",
        ticked(801),
        "- [x] Write the notes without a ticket",
        unticked(802),
        unticked(803),
      ),
      facts({
        801: { state: "completed" },
        802: { state: "open" },
        803: { state: "open" },
      }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Ship",
        state: "later",
        link: url(802),
        proofLink: url(801),
        reason: null,
      },
    ]);
  });

  it("gives no link to an open item that names no ticket", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", "- [ ] Write the notes by hand"),
      facts({}),
    );

    expect(reading.steps[0]?.link).toBeNull();
  });
});

describe("readPlan reads a step whose blocked-by links are unknown as blocked, not next", () => {
  it("reads an open step with unknown blockers as blocked and the open step after it as next", () => {
    const reading = readPlan(
      planText(
        "## Step 1: Ship",
        "",
        "Next: finish the reader.",
        "",
        unticked(301),
        "",
        "## Step 2: Show",
        "",
        unticked(302),
        "",
        "## Step 3: Prove",
        "",
        unticked(303),
      ),
      facts({
        301: { state: "open" },
        302: { state: "open", blockedBy: null },
        303: { state: "open" },
      }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Ship",
        state: "now",
        link: url(301),
        proofLink: null,
        reason: null,
      },
      {
        title: "Show",
        state: "blocked",
        link: url(302),
        proofLink: null,
        reason: "blocked-by links unknown",
      },
      {
        title: "Prove",
        state: "next",
        link: url(303),
        proofLink: null,
        reason: null,
      },
    ]);
  });
});

describe("readPlan reads a blocker whose state was not read as unknown", () => {
  it("gives a step with a blocker missing in the facts the state blocked and the reason blocked-by links unknown", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", unticked(901)),
      facts({
        901: { state: "open", blockedBy: [902] },
      }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Ship",
        state: "blocked",
        link: url(901),
        proofLink: null,
        reason: "blocked-by links unknown",
      },
    ]);
  });

  it("does not block a step whose blocker is read as completed", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", unticked(911)),
      facts({
        911: { state: "open", blockedBy: [912] },
        912: { state: "completed" },
      }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Ship",
        state: "later",
        link: url(911),
        proofLink: null,
        reason: null,
      },
    ]);
  });

  it("keeps a step with one free item free", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", unticked(921), unticked(922)),
      facts({
        921: { state: "open", blockedBy: [923] },
        922: { state: "open", blockedBy: [] },
        923: { state: "open" },
      }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Ship",
        state: "later",
        link: url(921),
        proofLink: null,
        reason: null,
      },
    ]);
  });
});

describe("readPlan reads the state of each blocker", () => {
  it("does not block a step whose blocker is closed as not planned", () => {
    const reading = readPlan(
      planText(
        "## Step 1: Read",
        "",
        "Next: write the states.",
        "",
        unticked(931),
        "",
        "## Step 2: Ship",
        "",
        unticked(932),
      ),
      facts({
        931: { state: "open" },
        932: { state: "open", blockedBy: [933] },
        933: { state: "not_planned" },
      }),
    );

    expect(reading.steps.map((step) => step.state)).toEqual(["now", "next"]);
  });

  it("blocks a step whose blocker is open", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", unticked(941)),
      facts({
        941: { state: "open", blockedBy: [942] },
        942: { state: "open" },
      }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Ship",
        state: "blocked",
        link: url(941),
        proofLink: null,
        reason: null,
      },
    ]);
  });
});

describe("readPlan gives the purpose line and no count", () => {
  it("gives the first sentence of the purpose paragraph", () => {
    const reading = readPlan(
      planText(
        "## Purpose",
        "",
        "Mission control for each service. It shows progress.",
        "",
        "## Step 1: Ship",
        "",
        unticked(1001),
      ),
      facts({ 1001: { state: "open" } }),
    );

    expect(reading.purpose).toBe("Mission control for each service.");
  });

  it("gives no purpose line when the plan has no purpose section", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", unticked(1101)),
      facts({ 1101: { state: "open" } }),
    );

    expect(reading.purpose).toBeNull();
  });

  it("returns only the purpose and the steps, and each step only its words and links", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", ticked(1201), unticked(1202)),
      facts({ 1201: { state: "completed" }, 1202: { state: "open" } }),
    );

    expect(Object.keys(reading).sort()).toEqual(["purpose", "steps"]);
    expect(Object.keys(reading.steps[0] ?? {}).sort()).toEqual([
      "link",
      "proofLink",
      "reason",
      "state",
      "title",
    ]);
  });
});
