// The facts each capability's evidence reads, gathered once through an injected source: each item's closing and its merged pull requests, and each flag's declaration, live run and vps activation (ADR 0193, ADR 0188, #2281). The source is faked, so this spec tests only the gathering (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { describe, expect, it, vi, type Mock } from "vitest";
import type { Capability } from "../kb/index.js";
import {
  gatherFacts,
  type EvidenceSource,
  type IssueRecord,
} from "./gather.js";

function capability(
  id: string,
  overrides: Partial<Capability> = {},
): Capability {
  return {
    file: "docs/domains/knowledge/CAPABILITIES.md",
    domain: "knowledge",
    line: 6,
    id,
    title: id,
    status: "decided",
    flag: { kind: "flag", name: `${id}.flag` },
    products: ["kore-local"],
    items: [],
    decidedBy: [],
    environments: new Map(),
    ...overrides,
  };
}

const ISSUE: IssueRecord = {
  closed: false,
  completed: false,
  labels: [],
  pullRequests: [],
};

/** A source that answers from the given tables; anything not listed is open, unmerged, undeclared and unactivated. */
function source(
  tables: {
    issues?: Record<number, Partial<IssueRecord>>;
    merged?: number[];
    declared?: string[];
    activations?: string[];
    liveRuns?: string[];
  } = {},
): { [K in keyof EvidenceSource]: Mock } {
  const merged = new Set(tables.merged ?? []);
  const declared = new Set(tables.declared ?? []);
  const activations = new Set(tables.activations ?? []);
  const liveRuns = new Set(tables.liveRuns ?? []);
  return {
    issue: vi.fn((number: number) =>
      Promise.resolve({ ...ISSUE, ...tables.issues?.[number] }),
    ),
    pullRequestMerged: vi.fn((number: number) =>
      Promise.resolve(merged.has(number)),
    ),
    declaredFlags: vi.fn(() => Promise.resolve(declared)),
    activations: vi.fn(() => Promise.resolve(activations)),
    liveRun: vi.fn((flag: string) => Promise.resolve(liveRuns.has(flag))),
  };
}

describe("items", () => {
  it("are shipped by merge only when closed as completed by a pull request that merged", async () => {
    const evidence = source({
      issues: {
        1: {
          closed: true,
          completed: true,
          labels: ["shape:impl"],
          pullRequests: [900],
        },
        2: {
          closed: true,
          completed: true,
          labels: ["shape:impl"],
          pullRequests: [901],
        },
        3: { closed: true, completed: false, pullRequests: [902] },
        4: { closed: false, labels: ["shape:impl"], pullRequests: [903] },
      },
      merged: [900, 902, 903],
    });
    const facts = await gatherFacts(
      [capability("kb-check", { items: [1, 2, 3, 4] })],
      evidence,
    );
    expect(facts.items.get(1)).toEqual({
      number: 1,
      labels: ["shape:impl"],
      closed: true,
      shippedByMerge: true,
    });
    expect(facts.items.get(2)?.shippedByMerge).toBe(false);
    expect(facts.items.get(3)).toEqual({
      number: 3,
      labels: [],
      closed: true,
      shippedByMerge: false,
    });
    expect(facts.items.get(4)).toEqual({
      number: 4,
      labels: ["shape:impl"],
      closed: false,
      shippedByMerge: false,
    });
    expect(evidence.pullRequestMerged).not.toHaveBeenCalledWith(902);
  });

  it("are read once each, however many capabilities name them", async () => {
    const evidence = source();
    await gatherFacts(
      [
        capability("kb-check", { items: [7, 8] }),
        capability("kb-links", { items: [8] }),
      ],
      evidence,
    );
    expect(evidence.issue.mock.calls).toEqual([[7], [8]]);
  });
});

describe("flags", () => {
  it("are declared from the manifest, live when a live run is confirmed, and activated only in vps", async () => {
    const evidence = source({
      declared: ["kb-check.flag"],
      activations: ["kb-check.flag@local", "kb-check.flag@vps"],
      liveRuns: ["kb-check.flag"],
    });
    const facts = await gatherFacts([capability("kb-check")], evidence);
    expect(facts.flags.get("kb-check.flag")).toEqual({
      declared: true,
      liveRun: true,
      activated: true,
    });
  });

  it("are not activated by a local activation alone, which tops out at built (ADR 0188)", async () => {
    const evidence = source({
      declared: ["kb-check.flag"],
      activations: ["kb-check.flag@local"],
    });
    const facts = await gatherFacts([capability("kb-check")], evidence);
    expect(facts.flags.get("kb-check.flag")).toEqual({
      declared: true,
      liveRun: false,
      activated: false,
    });
  });

  it("are not read for a flag: none capability, which has no flag to read", async () => {
    const evidence = source();
    const facts = await gatherFacts(
      [
        capability("kb-links", {
          flag: { kind: "none", reason: "no-behaviour-change" },
        }),
      ],
      evidence,
    );
    expect(facts.flags.size).toBe(0);
    expect(evidence.declaredFlags).not.toHaveBeenCalled();
    expect(evidence.activations).not.toHaveBeenCalled();
    expect(evidence.liveRun).not.toHaveBeenCalled();
  });
});
