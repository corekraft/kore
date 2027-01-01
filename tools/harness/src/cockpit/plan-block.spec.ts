import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { planBlockOf } from "./plan-block.js";
import type { TicketFacts } from "./plan-reader.js";

const PLAN = [
  "# Demo Plan",
  "",
  "## Purpose",
  "",
  "Show the demo cockpit. The second sentence is ignored.",
  "",
  "### Step 0: Add the probe",
  "",
  "- [x] [Shipped work](https://github.com/corekraft/kore/issues/5001)",
  "",
  "### Step 1: Run the probe",
  "",
  "- [ ] [Open work](https://github.com/corekraft/kore/issues/5002)",
  "",
].join("\n");

const DIGEST = createHash("sha256").update(PLAN).digest("hex").slice(0, 12);

const PLAN_WITH_NEXT = [
  "## Purpose",
  "",
  "Show the demo cockpit.",
  "",
  "### Step 0: Add the probe",
  "",
  "- [x] [Shipped work](https://github.com/corekraft/kore/issues/5001)",
  "",
  "### Step 1: Run the probe",
  "",
  "- [ ] [Open work](https://github.com/corekraft/kore/issues/5002)",
  "",
  "Next: [run the probe](https://github.com/corekraft/kore/issues/5002).",
  "",
  "### Step 2: Prove it",
  "",
  "- [ ] [Open work](https://github.com/corekraft/kore/issues/5003)",
  "",
].join("\n");

describe("planBlockOf reads each step state from the plan file alone", () => {
  it("reads a Next line as now and the first open step after it as next, with no ticket facts", () => {
    expect(
      planBlockOf({
        service: "demo",
        planFile: "demo.md",
        text: PLAN_WITH_NEXT,
      }).steps.map((step) => step.state),
    ).toEqual(["done", "now", "next"]);
  });

  it("never reads a step as blocked, because the dry run reads no ticket", () => {
    const states = planBlockOf({
      service: "demo",
      planFile: "demo.md",
      text: PLAN_WITH_NEXT,
    }).steps.map((step) => step.state);

    expect(states).not.toContain("blocked");
  });
});

describe("planBlockOf gives each step the fields the snapshot schema names", () => {
  it("gives each step its alias, title, state, subject key, ticket link and proof link, in plan order", () => {
    expect(
      planBlockOf({ service: "demo", planFile: "demo.md", text: PLAN }).steps,
    ).toEqual([
      {
        alias: "step-0",
        title: "Add the probe",
        state: "done",
        blockedCause: null,
        replaces: null,
        subjectKey: "demo:planstep:step-0",
        lastChange: null,
        link: null,
        proofLink: "https://github.com/corekraft/kore/issues/5001",
      },
      {
        alias: "step-1",
        title: "Run the probe",
        state: "later",
        blockedCause: null,
        replaces: null,
        subjectKey: "demo:planstep:step-1",
        lastChange: null,
        link: "https://github.com/corekraft/kore/issues/5002",
        proofLink: null,
      },
    ]);
  });
});

describe("planBlockOf reads each step state from the ticket facts it is given", () => {
  const url = (issue: number) =>
    `https://github.com/corekraft/kore/issues/${issue}`;
  const facts: TicketFacts = new Map([
    [url(5001), { state: "completed", blockedBy: [] }],
    [url(5002), { state: "not_planned", blockedBy: [] }],
  ]);

  it("prints a closed completed ticket with an open box as done, and a closed not-planned ticket as not done", () => {
    const text = [
      "## Purpose",
      "",
      "Show the demo cockpit.",
      "",
      "### Step 0: Add the probe",
      "",
      "- [ ] [Completed work](" + url(5001) + ")",
      "",
      "### Step 1: Run the probe",
      "",
      "- [x] [Dropped work](" + url(5002) + ")",
      "",
    ].join("\n");

    expect(
      planBlockOf(
        { service: "demo", planFile: "demo.md", text },
        facts,
      ).steps.map((step) => step.state),
    ).toEqual(["done", "later"]);
  });
});

describe("planBlockOf reads a step with unknown blocked-by links as blocked", () => {
  it("sets the blockedCause notice and does not name the step next", () => {
    const url = (issue: number) =>
      `https://github.com/corekraft/kore/issues/${issue}`;
    const text = [
      "## Purpose",
      "",
      "Show the demo cockpit.",
      "",
      "### Step 0: Add the probe",
      "",
      "Next: run the probe.",
      "",
      "- [ ] [Open work](" + url(5101) + ")",
      "",
      "### Step 1: Run the probe",
      "",
      "- [ ] [Unknown blockers](" + url(5102) + ")",
      "",
      "### Step 2: Prove it",
      "",
      "- [ ] [Open work](" + url(5103) + ")",
      "",
    ].join("\n");
    const facts: TicketFacts = new Map([
      [url(5101), { state: "open", blockedBy: [] }],
      [url(5102), { state: "open", blockedBy: null }],
      [url(5103), { state: "open", blockedBy: [] }],
    ]);

    expect(
      planBlockOf(
        { service: "demo", planFile: "demo.md", text },
        facts,
      ).steps.map((step) => ({
        state: step.state,
        blockedCause: step.blockedCause,
      })),
    ).toEqual([
      { state: "now", blockedCause: null },
      { state: "blocked", blockedCause: "blocked-by links unknown" },
      { state: "next", blockedCause: null },
    ]);
  });
});

describe("planBlockOf names the service, its purpose line and the plan file it was read from", () => {
  it("gives the service, the first sentence of Purpose, and the file and digest of the plan text", () => {
    const block = planBlockOf({
      service: "demo",
      planFile: "demo.md",
      text: PLAN,
    });

    expect({
      service: block.service,
      purpose: block.purpose,
      source: block.source,
    }).toEqual({
      service: "demo",
      purpose: "Show the demo cockpit.",
      source: { file: "infra/plans/demo.md", version: DIGEST },
    });
  });

  it("refuses a plan with no Purpose section and names the heading to add", () => {
    const text =
      "### Step 0: Add the probe\n\n- [ ] [Open](https://github.com/corekraft/kore/issues/5002)\n";

    expect(() =>
      planBlockOf({ service: "demo", planFile: "demo.md", text }),
    ).toThrow(
      new Error(
        'infra/plans/demo.md has no Purpose section. Add a "## Purpose" heading with a first sentence under it.',
      ),
    );
  });
});
