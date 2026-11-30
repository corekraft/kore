import { describe, expect, it } from "vitest";
import {
  wipGroupsOf,
  type PullRequestFacts,
  type WipGroups,
} from "./flow-limits.js";

// The work in progress by product and by shape stage is read from plain values; nothing here is stubbed, since the unit imports only types and constants.
const DAY = 86_400_000;
const ASOF = Date.parse("2026-11-29T00:00:00Z");
const at = (days: number) => new Date(ASOF + days * DAY);

/** An open pull request, created before as-of, with the labels its linked issue carries; each test overrides what it needs. */
function pull(overrides: Partial<PullRequestFacts> = {}): PullRequestFacts {
  return {
    number: 1,
    createdAt: at(-3),
    issueLabels: [],
    reviews: [],
    ...overrides,
  };
}

/** The work in progress at as-of, over these pull requests. */
const wipOf = (pulls: PullRequestFacts[]): WipGroups =>
  wipGroupsOf({ asOf: at(0), pulls });

/** Every shape stage of ADR 0192 in its order, none open. */
const NO_STAGES = [
  { stage: "decision", open: 0 },
  { stage: "contract", open: 0 },
  { stage: "implementation", open: 0 },
  { stage: "live proof", open: 0 },
  { stage: "activation", open: 0 },
];

describe("WIP groups: open pull requests per product, falling back to the plan18-* lane (plan 18, Flow limits; #2171)", () => {
  it("counts an open pull request once in each product its linked issues carry, against 2", () => {
    const wip = wipOf([
      pull({ number: 1, issueLabels: ["product-factory", "ready-for-agent"] }),
      pull({ number: 2, issueLabels: ["product-factory"] }),
      pull({ number: 3, issueLabels: ["product-backup"] }),
    ]);
    expect(wip.products).toEqual([
      {
        group: "product-backup",
        basis: "product",
        open: 1,
        limit: 2,
        binds: false,
      },
      {
        group: "product-factory",
        basis: "product",
        open: 2,
        limit: 2,
        binds: true,
      },
    ]);
  });

  it("falls back to the plan18-* lane of a pull request none of whose linked issues has a product label", () => {
    const wip = wipOf([pull({ issueLabels: ["plan18-measure"] })]);
    expect(wip.products).toEqual([
      {
        group: "plan18-measure",
        basis: "lane",
        open: 1,
        limit: 2,
        binds: false,
      },
    ]);
  });

  it("groups a pull request by its product label alone when it also carries a plan18-* lane", () => {
    const wip = wipOf([
      pull({ issueLabels: ["product-factory", "plan18-measure"] }),
    ]);
    expect(wip.products).toEqual([
      {
        group: "product-factory",
        basis: "product",
        open: 1,
        limit: 2,
        binds: false,
      },
    ]);
  });
});

describe("WIP groups: the order of the product rows, and what is left out (#2171)", () => {
  it("lists the product rows before the lane rows, each in name order", () => {
    const wip = wipOf([
      pull({ number: 1, issueLabels: ["plan18-write"] }),
      pull({ number: 2, issueLabels: ["plan18-measure"] }),
      pull({ number: 3, issueLabels: ["product-portal"] }),
      pull({ number: 4, issueLabels: ["product-backup"] }),
    ]);
    expect(wip.products.map((row) => row.group)).toEqual([
      "product-backup",
      "product-portal",
      "plan18-measure",
      "plan18-write",
    ]);
  });

  it("leaves out a pull request with neither a product nor a plan18-* label", () => {
    const wip = wipOf([
      pull({ issueLabels: ["ready-for-agent", "shape:impl"] }),
    ]);
    expect(wip.products).toEqual([]);
  });

  it("does not count a pull request opened after as-of, or closed by it", () => {
    const wip = wipOf([
      pull({ number: 1, createdAt: at(1), issueLabels: ["product-factory"] }),
      pull({
        number: 2,
        closedAt: at(0),
        issueLabels: ["product-factory"],
      }),
    ]);
    expect(wip.products).toEqual([]);
  });

  it("counts a pull request closed after as-of as open at as-of", () => {
    const wip = wipOf([
      pull({ closedAt: at(1), issueLabels: ["product-factory"] }),
    ]);
    expect(wip.products).toEqual([
      {
        group: "product-factory",
        basis: "product",
        open: 1,
        limit: 2,
        binds: false,
      },
    ]);
  });
});

describe("WIP groups: open pull requests per shape stage (ADR 0192; #2171)", () => {
  it("lists the five shape stages in ADR 0192's order, each at zero, when no pull request is open", () => {
    const wip = wipOf([]);
    expect(wip.stages).toEqual(NO_STAGES);
    expect(wip.unstaged).toBe(0);
  });

  it("counts an open pull request in the stage its linked issue's shape label names", () => {
    const wip = wipOf([
      pull({ number: 1, issueLabels: ["shape:decision"] }),
      pull({ number: 2, issueLabels: ["shape:contract"] }),
      pull({ number: 3, issueLabels: ["shape:impl"] }),
      pull({ number: 4, issueLabels: ["shape:live-proof"] }),
      pull({ number: 5, issueLabels: ["shape:activation"] }),
    ]);
    expect(wip.stages).toEqual([
      { stage: "decision", open: 1 },
      { stage: "contract", open: 1 },
      { stage: "implementation", open: 1 },
      { stage: "live proof", open: 1 },
      { stage: "activation", open: 1 },
    ]);
    expect(wip.unstaged).toBe(0);
  });

  it("counts a pull request once in each distinct stage its linked issues carry", () => {
    const wip = wipOf([
      pull({ issueLabels: ["shape:decision", "shape:impl"] }),
    ]);
    expect(wip.stages).toEqual([
      { stage: "decision", open: 1 },
      { stage: "contract", open: 0 },
      { stage: "implementation", open: 1 },
      { stage: "live proof", open: 0 },
      { stage: "activation", open: 0 },
    ]);
  });

  it("counts a pull request with no shape label, or only shape:dev-tooling, as unstaged", () => {
    const wip = wipOf([
      pull({ number: 1, issueLabels: ["product-factory"] }),
      pull({ number: 2, issueLabels: ["shape:dev-tooling"] }),
    ]);
    expect(wip.stages).toEqual(NO_STAGES);
    expect(wip.unstaged).toBe(2);
  });

  it("leaves out a pull request that is not open at as-of from every stage", () => {
    const wip = wipOf([
      pull({ createdAt: at(1), issueLabels: ["shape:impl"] }),
    ]);
    expect(wip.stages).toEqual(NO_STAGES);
    expect(wip.unstaged).toBe(0);
  });
});
