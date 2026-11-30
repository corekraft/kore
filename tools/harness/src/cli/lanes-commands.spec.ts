import { beforeEach, describe, expect, it, vi } from "vitest";
import { contextWith } from "./command-support.js";
import {
  LanesError,
  type BdWrite,
  type LanesSyncInput,
} from "../lanes/index.js";
import { lanesCommands } from "./lanes-commands.js";
import type { GraphReport } from "./lanes-graph.js";
import type { LeadReport } from "./lanes-next-lead.js";

const lead = vi.hoisted(() => ({
  leadReportOf: vi.fn(),
  renderLead: vi.fn(),
}));

// The next-lead proposal reads hc, GitHub and the ranking; lanes-next-lead.spec.ts and lanes-next-lead-ready.spec.ts
// cover that (#2234). Here it is mocked, so this spec checks only where the command puts the proposal.
vi.mock("./lanes-next-lead.js", () => ({
  leadReportOf: lead.leadReportOf,
  renderLead: lead.renderLead,
}));

const lanes = vi.hoisted(() => ({
  readLanesInput: vi.fn(),
  planSync: vi.fn(),
  applyWrites: vi.fn(),
  describeWrite: vi.fn(),
  resolveBdDatabase: vi.fn(),
}));

const graph = vi.hoisted(() => ({
  openGraphOf: vi.fn(),
  graphReportOf: vi.fn(),
  renderGraph: vi.fn(),
}));

// The reader, planner and applier are mocked (ADR 0098); the error class stays real so `instanceof` holds.
vi.mock("../lanes/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...lanes,
}));

// The graph report reads GitHub, checks the graph and prints it as text; lanes-graph.spec.ts covers all three (#2202).
// Here all three are mocked, so this spec checks only where the command puts the report, not what the text says.
// The real module is not imported at all: it pulls in the whole plan-graph check, which alone took over 2 s
// to load and broke the 1 s file budget (#2524).
vi.mock("./lanes-graph.js", () => ({
  openGraphOf: graph.openGraphOf,
  graphReportOf: graph.graphReportOf,
  renderGraph: graph.renderGraph,
}));

const INPUT: LanesSyncInput = { issues: [], prs: [], bd: [] };
const CREATE: BdWrite = {
  op: "create",
  id: "kore-1",
  title: "#1 one",
  priority: 2,
  labels: ["gh-1"],
  externalRef: "gh-1",
  description: "d",
};
const CLOSE: BdWrite = { op: "close", id: "kore-2", reason: "closed" };
const DB = "/repo/.beads/embeddeddolt";
const NAMED = `bd database: ${DB}\n`;
/** The database line under --json: one JSON object on stderr, like the error object. */
const NAMED_JSON = `${JSON.stringify({ database: DB })}\n`;
const CLEAN: GraphReport = { findings: 0, legacy: 0, top: [] };
/** The open graph a pass reads once, which the next-lead line and the graph report then share. */
const OPEN = { issues: [] };
/** What the stubbed renderGraph returns: the text every pass ends with. */
const GRAPH_TEXT = "graph text\n";
/** The graph report under --json: one JSON object on stderr, after the database line. */
const graphJson = (report: GraphReport) =>
  `${JSON.stringify({ graph: report })}\n`;
/** What the stubbed renderLead returns: the next-lead line that sits between the writes and the graph report. */
const LEAD_TEXT = "lead text\n";
const LEAD: LeadReport = {
  start: { next: "none", reason: "x" },
  stop: [],
  stopLeads: [],
};
/** The next-lead proposal under --json: one JSON object on stderr, after the database line and before the graph. */
const leadJson = (report: LeadReport) =>
  `${JSON.stringify({ lead: report })}\n`;

function harness(options: Record<string, string | boolean>, json = false) {
  const out: string[] = [];
  const err: string[] = [];
  const runner = { run: vi.fn() };
  const context = contextWith(
    {
      runner,
      root: () => Promise.resolve("/repo"),
      stdout: (text: string) => out.push(text),
      stderr: (text: string) => err.push(text),
    },
    options,
    json,
  );
  const run = () => lanesCommands.sync.run(context);
  return { run, runner, out: () => out.join(""), err: () => err.join("") };
}

beforeEach(() => {
  vi.resetAllMocks();
  lanes.readLanesInput.mockResolvedValue(INPUT);
  lanes.planSync.mockReturnValue([CREATE, CLOSE]);
  lanes.describeWrite.mockImplementation((write: BdWrite) =>
    write.op === "create" ? "create line" : "close line",
  );
  lanes.applyWrites.mockResolvedValue(undefined);
  lanes.resolveBdDatabase.mockResolvedValue(DB);
  graph.graphReportOf.mockResolvedValue(CLEAN);
  graph.renderGraph.mockReturnValue(GRAPH_TEXT);
  graph.openGraphOf.mockResolvedValue(OPEN);
  lead.leadReportOf.mockResolvedValue(LEAD);
  lead.renderLead.mockReturnValue(LEAD_TEXT);
});

describe("lanes sync --dry-run", () => {
  it("names the bd database, then prints each planned write as its text line, and applies nothing", async () => {
    const { run, runner, out } = harness({ "dry-run": true });
    expect(await run()).toBe(0);
    expect(out()).toBe(
      `${NAMED}create line\nclose line\n${LEAD_TEXT}${GRAPH_TEXT}`,
    );
    expect(lanes.applyWrites).not.toHaveBeenCalled();
    expect(runner.run).not.toHaveBeenCalled();
    expect(lanes.readLanesInput).toHaveBeenCalledWith(runner, "/repo", DB);
  });

  it("prints the same writes as one JSON array under --json, and names the database on stderr", async () => {
    const { run, out, err } = harness({ "dry-run": true }, true);
    expect(await run()).toBe(0);
    expect(JSON.parse(out())).toEqual([CREATE, CLOSE]);
    expect(err()).toBe(`${NAMED_JSON}${leadJson(LEAD)}${graphJson(CLEAN)}`);
    expect(lanes.applyWrites).not.toHaveBeenCalled();
  });

  it("says there is nothing to write, in text and as an empty array in JSON", async () => {
    lanes.planSync.mockReturnValue([]);
    const text = harness({ "dry-run": true });
    await text.run();
    expect(text.out()).toBe(`${NAMED}no writes\n${LEAD_TEXT}${GRAPH_TEXT}`);
    const json = harness({ "dry-run": true }, true);
    await json.run();
    expect(json.out()).toBe("[]\n");
  });
});

describe("lanes sync", () => {
  it("resolves the bd database once, in the checkout, and hands that one path to the reader and the applier", async () => {
    const { run, runner } = harness({});
    expect(await run()).toBe(0);
    expect(lanes.resolveBdDatabase).toHaveBeenCalledTimes(1);
    expect(lanes.resolveBdDatabase).toHaveBeenCalledWith(runner, "/repo");
    expect(lanes.readLanesInput).toHaveBeenCalledWith(runner, "/repo", DB);
    expect(lanes.applyWrites).toHaveBeenCalledWith(
      runner,
      "/repo",
      DB,
      [CREATE, CLOSE],
      expect.any(Function),
    );
  });

  it("names the bd database before the first write lands, then prints each write as it lands", async () => {
    const { run, out } = harness({});
    lanes.applyWrites.mockImplementation(
      async (
        _runner: unknown,
        _root: string,
        _database: string,
        writes: BdWrite[],
        done: (w: BdWrite) => void,
      ) => {
        expect(out()).toBe(NAMED);
        for (const write of writes) {
          done(write);
        }
      },
    );
    expect(await run()).toBe(0);
    expect(out()).toBe(
      `${NAMED}create line\nclose line\n${LEAD_TEXT}${GRAPH_TEXT}`,
    );
  });

  it("prints the applied writes as one JSON array under --json, once they all land, with the database on stderr", async () => {
    const { run, out, err } = harness({}, true);
    expect(await run()).toBe(0);
    expect(JSON.parse(out())).toEqual([CREATE, CLOSE]);
    expect(err()).toBe(`${NAMED_JSON}${leadJson(LEAD)}${graphJson(CLEAN)}`);
  });
});

describe("lanes sync's graph report", () => {
  it("runs the graph report on every pass, dry run or not, once", async () => {
    await harness({ "dry-run": true }).run();
    await harness({}).run();
    expect(graph.graphReportOf).toHaveBeenCalledTimes(2);
  });

  it("appends the report after the writes, so the output ends with it", async () => {
    await harness({}).run();
    expect(graph.graphReportOf.mock.invocationCallOrder[0]).toBeGreaterThan(
      lanes.applyWrites.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("hands the report to renderGraph and prints what it returns as the last text", async () => {
    const found: GraphReport = { findings: 2, legacy: 1, top: [] };
    graph.graphReportOf.mockResolvedValue(found);
    const { run, out } = harness({ "dry-run": true });
    expect(await run()).toBe(0);
    expect(graph.renderGraph).toHaveBeenCalledWith(found);
    expect(out()).toBe(
      `${NAMED}create line\nclose line\n${LEAD_TEXT}${GRAPH_TEXT}`,
    );
  });

  it("prints the report under --json as one JSON object on stderr, after the database line", async () => {
    const found: GraphReport = { findings: 3, legacy: 0, top: [] };
    graph.graphReportOf.mockResolvedValue(found);
    const { run, err } = harness({}, true);
    expect(await run()).toBe(0);
    expect(err()).toBe(`${NAMED_JSON}${leadJson(LEAD)}${graphJson(found)}`);
  });

  it("hands a check that could not run to renderGraph, prints its text, and still exits 0", async () => {
    graph.graphReportOf.mockResolvedValue({ error: "gh failed." });
    const { run, out } = harness({});
    expect(await run()).toBe(0);
    expect(graph.renderGraph).toHaveBeenCalledWith({ error: "gh failed." });
    expect(out()).toMatch(new RegExp(`${GRAPH_TEXT}$`));
  });

  it("reports a check that could not run under --json, and still exits 0", async () => {
    graph.graphReportOf.mockResolvedValue({ error: "gh failed." });
    const { run, err, out } = harness({}, true);
    expect(await run()).toBe(0);
    expect(JSON.parse(out())).toEqual([CREATE, CLOSE]);
    expect(err()).toBe(
      `${NAMED_JSON}${leadJson(LEAD)}${graphJson({ error: "gh failed." })}`,
    );
  });

  it("does not run when bd names no database, or when a write stops the sync", async () => {
    lanes.resolveBdDatabase.mockRejectedValueOnce(
      new LanesError("bd where found no database for /repo: none."),
    );
    await harness({}).run();
    lanes.applyWrites.mockRejectedValueOnce(new LanesError("stopped"));
    await harness({}).run();
    expect(graph.graphReportOf).not.toHaveBeenCalled();
  });
});

describe("lanes sync failures", () => {
  it("exits 1 when bd names no database, and reads and writes nothing", async () => {
    lanes.resolveBdDatabase.mockRejectedValue(
      new LanesError("bd where found no database for /repo: none."),
    );
    const { run, err, out } = harness({});
    expect(await run()).toBe(1);
    expect(err()).toBe("bd where found no database for /repo: none.\n");
    expect(out()).toBe("");
    expect(lanes.readLanesInput).not.toHaveBeenCalled();
    expect(lanes.applyWrites).not.toHaveBeenCalled();
  });

  it("exits 1 on a stopped run and names the failure on stderr", async () => {
    lanes.applyWrites.mockRejectedValue(
      new LanesError(
        "lanes sync stopped at close kore-2: bd close failed: boom",
      ),
    );
    const { run, err, out } = harness({});
    expect(await run()).toBe(1);
    expect(err()).toBe(
      "lanes sync stopped at close kore-2: bd close failed: boom\n",
    );
    expect(out()).toBe(NAMED);
  });

  it("reports a stopped run as one JSON error object under --json", async () => {
    lanes.applyWrites.mockRejectedValue(new LanesError("stopped"));
    const { run, err } = harness({}, true);
    expect(await run()).toBe(1);
    expect(err()).toBe(
      `${NAMED_JSON}${JSON.stringify({ error: "stopped" })}\n`,
    );
  });

  it("lets an error that is not a LanesError propagate, since it is a bug", async () => {
    lanes.applyWrites.mockRejectedValue(new Error("unexpected"));
    await expect(harness({}).run()).rejects.toThrow("unexpected");
  });
});

describe("lanes sync's next-lead line (#2234)", () => {
  it("reads the proposal after the writes land, so it sees the items they made", async () => {
    expect(await harness({}).run()).toBe(0);
    expect(lead.leadReportOf.mock.invocationCallOrder[0]).toBeGreaterThan(
      lanes.applyWrites.mock.invocationCallOrder[0] ?? 0,
    );
    expect(lead.renderLead).toHaveBeenCalledWith(LEAD);
  });

  it("reads and prints the proposal on a dry run too", async () => {
    expect(await harness({ "dry-run": true }).run()).toBe(0);
    expect(lead.leadReportOf).toHaveBeenCalledTimes(1);
    expect(lead.renderLead).toHaveBeenCalledWith(LEAD);
  });

  it("hands a proposal that could not run to renderLead, and still exits 0", async () => {
    lead.leadReportOf.mockResolvedValue({ error: "hc is down" });
    const { run } = harness({});
    expect(await run()).toBe(0);
    expect(lead.renderLead).toHaveBeenCalledWith({ error: "hc is down" });
  });

  it("reads the open graph once after the writes, and hands that one read to the proposal and the graph report", async () => {
    expect(await harness({}).run()).toBe(0);
    expect(graph.openGraphOf).toHaveBeenCalledTimes(1);
    expect(graph.openGraphOf.mock.invocationCallOrder[0]).toBeGreaterThan(
      lanes.applyWrites.mock.invocationCallOrder[0] ?? 0,
    );
    expect(lead.leadReportOf.mock.calls[0]?.[1]).toBe(OPEN);
    expect(graph.graphReportOf.mock.calls[0]?.[1]).toBe(OPEN);
  });

  it("does not read the proposal when bd names no database", async () => {
    lanes.resolveBdDatabase.mockRejectedValueOnce(
      new LanesError("bd where found no database for /repo: none."),
    );
    await harness({}).run();
    expect(lead.leadReportOf).not.toHaveBeenCalled();
  });
});
