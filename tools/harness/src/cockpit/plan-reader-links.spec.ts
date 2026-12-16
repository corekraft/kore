import { describe, expect, it } from "vitest";
import { readPlan } from "./plan-reader.js";
import {
  facts,
  planText,
  ticked,
  unticked,
  url,
} from "./plan-reader-support.js";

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
      facts({ 801: { open: false }, 802: { open: true }, 803: { open: true } }),
    );

    expect(reading.steps).toEqual([
      {
        title: "Step 1: Ship",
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
      facts({ 1001: { open: true } }),
    );

    expect(reading.purpose).toBe("Mission control for each service.");
  });

  it("gives no purpose line when the plan has no purpose section", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", unticked(1101)),
      facts({ 1101: { open: true } }),
    );

    expect(reading.purpose).toBeNull();
  });

  it("returns only the purpose and the steps, and each step only its words and links", () => {
    const reading = readPlan(
      planText("## Step 1: Ship", "", ticked(1201), unticked(1202)),
      facts({ 1201: { open: false }, 1202: { open: true } }),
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
