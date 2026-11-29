import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LeadInput, LeadProposal } from "../lanes/index.js";
import type { CommandContext } from "../runtime/index.js";
import type { OpenGraph } from "./lanes-graph.js";
import { contextWith } from "./command-support.js";
import { leadReportOf } from "./lanes-next-lead.js";

// The ready lanes, hc and the planner are mocked (ADR 0098): this spec checks what the reader hands each unit and
// how it reports, not what those units answer. The error classes stay real so `instanceof` holds.
const mocks = vi.hoisted(() => ({
  readyLanesOf: vi.fn(),
  terminalsFor: vi.fn(),
  laneOf: vi.fn(),
  proposeLead: vi.fn<(input: LeadInput) => LeadProposal>(),
}));

vi.mock("./lanes-next-lead-ready.js", () => ({
  readyLanesOf: mocks.readyLanesOf,
}));
vi.mock("../session/index.js", () => ({
  terminalsFor: mocks.terminalsFor,
  hcMessage: (error: { error: { message: string } }) => error.error.message,
}));
vi.mock("../lanes/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  laneOf: mocks.laneOf,
  proposeLead: mocks.proposeLead,
}));

const PROPOSAL = {
  start: { next: "none", reason: "no product has ready work" },
  stop: [],
  stopLeads: [],
} as const;

/** The open graph a pass reads once: an empty one here, since the reader's own tests use the ready lanes it is given. */
const OPEN: OpenGraph = { issues: [] };
/** The next-lead report for a pass whose open graph read is the empty one. */
const leadNow = (context: CommandContext) => leadReportOf(context, OPEN);

/** The input the planner was given on its nth call; a call that never happened fails the test. */
function proposedAt(call: number): LeadInput {
  const input = mocks.proposeLead.mock.calls[call]?.[0];
  if (input === undefined) {
    throw new Error(`proposeLead was not called ${call + 1} time(s)`);
  }
  return input;
}

/** Live hc terminals by name, as hc's listing reports them. */
function liveTerminals(...names: string[]) {
  const list = names.map((name) => ({
    id: name,
    name,
    state: "live",
    labels: {},
    cwd: "/",
  }));
  mocks.terminalsFor.mockReturnValue({
    list: vi.fn().mockResolvedValue(list),
  });
}

/** The ready lanes lanes sync's reader returns, with the open issues the topic lanes are counted from. */
function readyLanes(
  lanes: string[],
  issues: { number: number }[] = [],
  top?: string,
) {
  mocks.readyLanesOf.mockResolvedValue({
    issues,
    lanes,
    ...(top === undefined ? {} : { top }),
  });
}

function harness(fakes: Record<string, unknown> = {}) {
  const fs = {
    exists: vi.fn().mockResolvedValue(false),
    readFile: vi.fn().mockResolvedValue(""),
  };
  const context = contextWith({
    runner: { run: vi.fn() },
    root: () => Promise.resolve("/repo"),
    fs,
    env: { HOME: "/home/agent" },
    hostLoad: { oneMinute: () => 1 },
    stdout: vi.fn(),
    stderr: vi.fn(),
    ...fakes,
  });
  return { context, fs };
}

beforeEach(() => {
  vi.resetAllMocks();
  liveTerminals();
  readyLanes([]);
  mocks.laneOf.mockReturnValue(undefined);
  mocks.proposeLead.mockReturnValue(PROPOSAL);
});

describe("leadReportOf: what it cannot read", () => {
  it("reports hc's error and reads nothing else when hc cannot list its terminals", async () => {
    mocks.terminalsFor.mockReturnValue({
      list: vi.fn().mockResolvedValue({
        error: { kind: "unavailable", message: "hc is down" },
      }),
    });
    const { context } = harness();
    expect(await leadNow(context)).toEqual({
      error:
        "hc cannot list its terminals, so no lead is known: hc is down. Nothing is proposed.",
    });
    expect(mocks.readyLanesOf).not.toHaveBeenCalled();
    expect(mocks.proposeLead).not.toHaveBeenCalled();
  });

  it("reports the open graph's read that failed, with its message, and proposes nothing", async () => {
    const { context } = harness();
    expect(await leadReportOf(context, { error: "gh failed" })).toEqual({
      error: "gh failed",
    });
    expect(mocks.readyLanesOf).not.toHaveBeenCalled();
    expect(mocks.proposeLead).not.toHaveBeenCalled();
  });

  it("reads the ready lanes from the open graph the pass already read, not from GitHub", async () => {
    const { context } = harness();
    const issues = [
      {
        number: 1,
        state: "open" as const,
        labels: [],
        body: "",
        blockedBy: [],
      },
    ];
    await leadReportOf(context, { issues });
    expect(mocks.readyLanesOf).toHaveBeenCalledWith(context, "/repo", issues);
  });
});

describe("leadReportOf: leads and the top product", () => {
  it("marks a product as led when its lead terminal is live", async () => {
    readyLanes(["product-backup", "product-portal"]);
    liveTerminals("lane-product-backup");
    await leadNow(harness().context);
    expect([...proposedAt(0).leads]).toEqual(["product-backup"]);
    expect(proposedAt(0).lanes).toEqual(["product-backup", "product-portal"]);
  });

  it("passes the top product's lane through, and none when the repository ranks none", async () => {
    readyLanes(["product-backup"], [], "product-backup");
    await leadNow(harness().context);
    expect(proposedAt(0).top).toBe("product-backup");
    readyLanes(["product-backup"]);
    await leadNow(harness().context);
    expect(proposedAt(1).top).toBeUndefined();
  });
});

describe("leadReportOf: topic lanes", () => {
  it("counts each running topic lane's held items that no product has picked up", async () => {
    const issues = [{ number: 10 }, { number: 11 }];
    readyLanes([], issues);
    liveTerminals("lane-plan18-graph", "lane-plan18-measure");
    mocks.laneOf.mockImplementation((number: number) =>
      number === 10 ? "plan18-graph" : "product-backup",
    );
    await leadNow(harness().context);
    expect([...proposedAt(0).topics]).toEqual([
      ["plan18-graph", 1],
      ["plan18-measure", 0],
    ]);
  });

  it("does not count a topic lane that is not running, nor a plain shell terminal", async () => {
    readyLanes([], [{ number: 10 }]);
    liveTerminals("lane-plan18-graph");
    mocks.terminalsFor.mockReturnValue({
      list: vi.fn().mockResolvedValue([
        {
          id: "a",
          name: "lane-plan18-graph",
          state: "finished",
          labels: {},
          cwd: "/",
        },
        { id: "b", state: "live", labels: {}, cwd: "/" },
      ]),
    });
    await leadNow(harness().context);
    expect([...proposedAt(0).topics]).toEqual([]);
  });
});

describe("leadReportOf: product leads to stop", () => {
  it("hands the planner every product lead terminal that is live, ready work or not", async () => {
    readyLanes(["product-backup"]);
    liveTerminals(
      "lane-product-backup",
      "lane-product-old",
      "lane-plan18-graph",
    );
    await leadNow(harness().context);
    expect([...proposedAt(0).productLeads]).toEqual([
      "product-backup",
      "product-old",
    ]);
  });

  it("does not count a product lead terminal that is not live", async () => {
    readyLanes([]);
    mocks.terminalsFor.mockReturnValue({
      list: vi.fn().mockResolvedValue([
        {
          id: "a",
          name: "lane-product-old",
          state: "finished",
          labels: {},
          cwd: "/",
        },
      ]),
    });
    await leadNow(harness().context);
    expect(proposedAt(0).productLeads.size).toBe(0);
  });

  it("reports the stops the planner proposes, and stops nothing itself", async () => {
    readyLanes([]);
    liveTerminals("lane-product-old");
    mocks.proposeLead.mockReturnValue({
      ...PROPOSAL,
      stopLeads: ["product-old"],
    });
    const runner = { run: vi.fn() };
    const { context } = harness({ runner });
    expect(await leadNow(context)).toMatchObject({
      stopLeads: ["product-old"],
    });
    expect(mocks.terminalsFor).toHaveBeenCalledTimes(1);
    expect(runner.run).not.toHaveBeenCalled();
  });
});

describe("leadReportOf: load and saved spaces", () => {
  it("takes the host's 1-minute load, and fails closed when the host reports none", async () => {
    readyLanes(["product-backup"]);
    await leadNow(harness({ hostLoad: { oneMinute: () => 9 } }).context);
    expect(proposedAt(0).load).toBe(9);
    await leadNow(harness({ hostLoad: undefined }).context);
    expect(proposedAt(1).load).toBe(Number.POSITIVE_INFINITY);
  });

  it("counts a lane's space as saved when its file names an id, under the home directory", async () => {
    readyLanes(["product-backup", "product-portal"]);
    const { context, fs } = harness();
    fs.exists.mockImplementation((path: string) =>
      Promise.resolve(path === "/home/agent/lanes/spaces/lane-product-backup"),
    );
    fs.readFile.mockResolvedValue("ws-1\n");
    await leadNow(context);
    expect([...proposedAt(0).spaces]).toEqual(["product-backup"]);
  });

  it("does not count an empty space file, nor any space when HOME is unset", async () => {
    readyLanes(["product-backup"]);
    const empty = harness();
    empty.fs.exists.mockResolvedValue(true);
    empty.fs.readFile.mockResolvedValue("  \n");
    await leadNow(empty.context);
    expect(proposedAt(0).spaces.size).toBe(0);
    await leadNow(harness({ env: {} }).context);
    expect(proposedAt(1).spaces.size).toBe(0);
  });
});
