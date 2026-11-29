import { describe, expect, it } from "vitest";
import { renderLead, type LeadReport } from "./lanes-next-lead.js";

/** A report that proposes no start and stops nothing: the reader's answer for a pass with no ready product. */
const PROPOSAL = {
  start: { next: "none", reason: "no product has ready work" },
  stop: [],
  stopLeads: [],
} as const;

describe("renderLead", () => {
  const start = (lane: string): LeadReport => ({
    start: { next: "start", lane, space: `~/lanes/spaces/lane-${lane}` },
    stop: [],
    stopLeads: [],
  });

  it("names the one lane to start and its space, as a proposal that starts nothing", () => {
    expect(renderLead(start("product-backup"))).toBe(
      "Next product lead: product-backup, in the space saved at ~/lanes/spaces/lane-product-backup. A proposal only: nothing is started.\nTopic lanes to stop: none.\nProduct leads to stop: none.\n",
    );
  });

  it("says none, with the reason, when no product is proposed", () => {
    expect(renderLead(PROPOSAL)).toBe(
      "Next product lead: none; no product has ready work.\nTopic lanes to stop: none.\nProduct leads to stop: none.\n",
    );
  });

  it("says wait, naming the load, when the load is 8 or more", () => {
    const report: LeadReport = {
      start: { next: "wait", lane: "product-backup", load: 9.004 },
      stop: [],
      stopLeads: [],
    };
    expect(renderLead(report)).toBe(
      "Next product lead: wait; product-backup is next, but the 1-minute load is 9.00 (8 or more pauses starts). Nothing is proposed this pass.\nTopic lanes to stop: none.\nProduct leads to stop: none.\n",
    );
  });

  it("says the load is unknown when the host reports none", () => {
    const report: LeadReport = {
      start: {
        next: "wait",
        lane: "product-backup",
        load: Number.POSITIVE_INFINITY,
      },
      stop: [],
      stopLeads: [],
    };
    expect(renderLead(report)).toContain("the 1-minute load is unknown");
  });

  it("names a missing space and how to save one", () => {
    const report: LeadReport = {
      start: {
        next: "space",
        lane: "product-backup",
        space: "~/lanes/spaces/lane-product-backup",
      },
      stop: [],
      stopLeads: [],
    };
    expect(renderLead(report)).toBe(
      "Next product lead: product-backup, but it has no saved Herdr space. Make one from the Mac (herdr-app do space.new --machine kore-agents) and save its id at ~/lanes/spaces/lane-product-backup. Nothing is proposed this pass.\nTopic lanes to stop: none.\nProduct leads to stop: none.\n",
    );
  });
});

describe("renderLead: the stops and a read that failed", () => {
  it("names the topic lanes to stop by their terminal, and says what each held", () => {
    const report: LeadReport = {
      ...PROPOSAL,
      stop: ["plan18-graph", "plan18-measure"],
    };
    expect(renderLead(report)).toContain(
      "Topic lanes to stop: lane-plan18-graph, lane-plan18-measure; every item each held is labelled for a product and picked up.",
    );
  });

  it("names the product leads to stop by their lead terminal, and says nothing is stopped", () => {
    const report: LeadReport = {
      ...PROPOSAL,
      stopLeads: ["product-old", "product-retired"],
    };
    expect(renderLead(report)).toBe(
      "Next product lead: none; no product has ready work.\nTopic lanes to stop: none.\nProduct leads to stop: lane-product-old, lane-product-retired; each has no ready work left. A proposal only: nothing is stopped.\n",
    );
  });

  it("names the read that could not run, with its message", () => {
    expect(renderLead({ error: "gh failed." })).toBe(
      "Next product lead: could not run: gh failed.\n",
    );
  });
});
