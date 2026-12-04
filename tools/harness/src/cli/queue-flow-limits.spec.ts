import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  flowLimitsOf,
  type FlagFacts,
  type FlowLimits,
  type PullRequestFacts,
} from "../flow/index.js";
import { GuardrailError, modeOf, readInventory } from "../guardrail/index.js";
import { contextWith } from "./command-support.js";
import { limitReadsOf } from "./flow-constraint-limit-reads.js";
import { verificationProofs } from "./flow-constraint-proofs.js";
import { QueueError } from "./queue-error.js";
import { flowLimitsOutcome, guardrailModeOf } from "./queue-flow-limits.js";

vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  flowLimitsOf: vi.fn(),
}));
vi.mock("../guardrail/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readInventory: vi.fn(),
  modeOf: vi.fn(),
}));
vi.mock("./flow-constraint-limit-reads.js", () => ({ limitReadsOf: vi.fn() }));
vi.mock("./flow-constraint-proofs.js", () => ({ verificationProofs: vi.fn() }));

const NOW = new Date("2026-11-29T12:00:00Z");
const PULLS: PullRequestFacts[] = [
  {
    number: 9,
    createdAt: new Date("2026-11-28T00:00:00Z"),
    issueLabels: ["plan18-graph"],
    reviews: [],
  },
];
const FLAGS: FlagFacts[] = [{ flag: "app-flags", on: false }];
const PROOFS = [
  {
    idea: "0001",
    flag: "app-flags",
    environment: "local",
    at: new Date("2026-11-27T00:00:00Z"),
  },
];
const LIMITS: FlowLimits = {
  lanes: [{ lane: "plan18-graph", open: 1, limit: 2, binds: false }],
  approvedUnlanded: { count: 0, limit: 4, binds: false },
  darkUnprovenFlags: { count: 1, limit: 6, binds: false, flags: ["app-flags"] },
  proofCapacity: { proofsInWindow: 1, perWeek: 0.5 },
  provisional: false,
};

const inventoryWith = (mode?: "audit" | "enforce") => ({
  guardrails:
    mode === undefined
      ? []
      : [
          {
            rule: "flow-limits",
            kind: "report" as const,
            mode,
            owner: "tools/harness/src/queue/flow-limits.ts",
          },
        ],
});

function contextOf() {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const fs = { readFile: vi.fn(), writeFile: vi.fn() };
  const context = contextWith({
    fs,
    root: () => Promise.resolve("/repo"),
    clock: { now: () => NOW },
    stdout,
    stderr,
  });
  return { context, fs };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readInventory).mockResolvedValue(inventoryWith("audit"));
  vi.mocked(modeOf).mockReturnValue("audit");
  vi.mocked(limitReadsOf).mockResolvedValue({ flags: FLAGS, pulls: PULLS });
  vi.mocked(verificationProofs).mockResolvedValue(PROOFS);
  vi.mocked(flowLimitsOf).mockReturnValue(LIMITS);
});

describe("queue flow limits: the mode the rule is in", () => {
  it("reads the flow-limits rule's mode from the inventory, as plan graph-check --all does", async () => {
    const inventory = inventoryWith("audit");
    vi.mocked(readInventory).mockResolvedValue(inventory);
    const { context } = contextOf();
    expect((await flowLimitsOutcome(context)).mode).toBe("audit");
    expect(modeOf).toHaveBeenCalledWith(inventory, "flow-limits");
  });

  it("reads enforce when the inventory lists the rule as enforce", async () => {
    const inventory = inventoryWith("enforce");
    vi.mocked(readInventory).mockResolvedValue(inventory);
    vi.mocked(modeOf).mockReturnValue("enforce");
    const { context } = contextOf();
    expect((await flowLimitsOutcome(context)).mode).toBe("enforce");
    expect(modeOf).toHaveBeenCalledWith(inventory, "flow-limits");
  });

  it("reads the mode of whichever rule it is asked for", async () => {
    const inventory = {
      guardrails: [
        {
          rule: "factory-budget",
          kind: "report" as const,
          mode: "enforce" as const,
          owner: "tools/harness/src/cli/queue-factory-budget.ts",
        },
      ],
    };
    vi.mocked(readInventory).mockResolvedValue(inventory);
    vi.mocked(modeOf).mockReturnValue("enforce");
    const { context } = contextOf();
    expect(await guardrailModeOf(context, "factory-budget")).toBe("enforce");
    expect(modeOf).toHaveBeenCalledWith(inventory, "factory-budget");
  });

  it("reads audit when the inventory does not list the rule yet, as the whole-graph rule does", async () => {
    vi.mocked(readInventory).mockResolvedValue(inventoryWith());
    const { context } = contextOf();
    expect((await flowLimitsOutcome(context)).mode).toBe("audit");
    expect(modeOf).not.toHaveBeenCalled();
  });

  it("fails closed: names the inventory's fix and refuses, reading no figures, when the inventory cannot be read", async () => {
    const fix =
      ".claude/guardrails.yaml is missing. Restore it from git, then rerun.";
    vi.mocked(readInventory).mockRejectedValue(new GuardrailError(fix));
    const { context } = contextOf();
    await expect(flowLimitsOutcome(context)).rejects.toThrow(QueueError);
    await expect(flowLimitsOutcome(context)).rejects.toThrow(fix);
    expect(limitReadsOf).not.toHaveBeenCalled();
    expect(flowLimitsOf).not.toHaveBeenCalled();
  });

  it("lets a programming fault from the inventory read propagate", async () => {
    vi.mocked(readInventory).mockRejectedValue(new TypeError("boom"));
    const { context } = contextOf();
    await expect(flowLimitsOutcome(context)).rejects.toThrow(TypeError);
  });
});

describe("queue flow limits: the figures as of the clock", () => {
  it("reads the pull requests, flags and counted proofs, then computes the limits as of now", async () => {
    const { context } = contextOf();
    const outcome = await flowLimitsOutcome(context);
    expect(limitReadsOf).toHaveBeenCalledWith(context, NOW);
    expect(verificationProofs).toHaveBeenCalledWith(context);
    expect(flowLimitsOf).toHaveBeenCalledWith({
      asOf: NOW,
      pulls: PULLS,
      flags: FLAGS,
      proofs: PROOFS,
    });
    expect(outcome).toEqual({ mode: "audit", limits: LIMITS });
  });

  it("returns the pull request or flag read's error, and reads no proofs and computes nothing", async () => {
    vi.mocked(limitReadsOf).mockResolvedValue({
      error: "gh could not list the pull requests: boom.",
    });
    const { context } = contextOf();
    expect(await flowLimitsOutcome(context)).toEqual({
      mode: "audit",
      error: "gh could not list the pull requests: boom.",
    });
    expect(verificationProofs).not.toHaveBeenCalled();
    expect(flowLimitsOf).not.toHaveBeenCalled();
  });

  it("returns the proof read's error, and computes nothing", async () => {
    vi.mocked(verificationProofs).mockResolvedValue({
      error: "the release chart lock cannot be read.",
    });
    const { context } = contextOf();
    expect(await flowLimitsOutcome(context)).toEqual({
      mode: "audit",
      error: "the release chart lock cannot be read.",
    });
    expect(flowLimitsOf).not.toHaveBeenCalled();
  });
});
