import { beforeEach, describe, expect, it, vi } from "vitest";
import { contextWith } from "./command-support.js";
import { lanesCommands } from "./lanes-commands.js";
import { markerTrustFor } from "./poll-helpers.js";

const lanes = vi.hoisted(() => ({
  readLanesInput: vi.fn(),
  planSync: vi.fn(),
  applyWrites: vi.fn(),
  describeWrite: vi.fn(),
  resolveBdDatabase: vi.fn(),
}));

vi.mock("../lanes/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...lanes,
}));

vi.mock("./lanes-graph.js", () => ({
  openGraphOf: vi.fn(() => Promise.resolve({ issues: [] })),
  graphReportOf: vi.fn(() =>
    Promise.resolve({ findings: 0, legacy: 0, top: [] }),
  ),
  renderGraph: vi.fn(() => ""),
}));

vi.mock("./lanes-next-lead.js", () => ({
  leadReportOf: vi.fn(() =>
    Promise.resolve({
      start: { next: "none", reason: "x" },
      stop: [],
      stopLeads: [],
    }),
  ),
  renderLead: vi.fn(() => ""),
}));

vi.mock("./poll-helpers.js", () => ({ markerTrustFor: vi.fn() }));

const DB = "/repo/.beads/embeddeddolt";

function harness() {
  const err: string[] = [];
  const runner = { run: vi.fn() };
  const context = contextWith(
    {
      runner,
      root: () => Promise.resolve("/repo"),
      stdout: () => undefined,
      stderr: (text: string) => err.push(text),
    },
    {},
    false,
  );
  return {
    run: () => lanesCommands.sync.run(context),
    runner,
    err: () => err.join(""),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  lanes.readLanesInput.mockResolvedValue({
    issues: [],
    prs: [],
    bd: [],
    trust: undefined,
  });
  lanes.planSync.mockReturnValue([]);
  lanes.resolveBdDatabase.mockResolvedValue(DB);
});

describe("lanes sync with marker-known-authors on", () => {
  it("reads the lanes input with the owner trust, so each issue author is read through the same filter", async () => {
    vi.mocked(markerTrustFor).mockResolvedValue({
      value: { owner: "junners" },
    });
    const { run, runner } = harness();
    expect(await run()).toBe(0);
    expect(markerTrustFor).toHaveBeenCalledWith(expect.anything());
    expect(lanes.readLanesInput).toHaveBeenCalledWith(runner, "/repo", DB, {
      owner: "junners",
    });
  });

  it("refuses with the reason before any gh or bd read when the owner login cannot be trusted", async () => {
    vi.mocked(markerTrustFor).mockResolvedValue({
      error:
        "The marker-known-authors flag is on, but .claude/harness.json names no ownerLogin, so no owner login can be trusted. Set ownerLogin there, then rerun.",
    });
    const { run, runner, err } = harness();
    expect(await run()).toBe(1);
    expect(err()).toMatch(/names no ownerLogin/);
    expect(runner.run).not.toHaveBeenCalled();
    expect(lanes.readLanesInput).not.toHaveBeenCalled();
  });

  it("refuses with the shared read's cause and fix when the overlay cannot be read, and reads no issue", async () => {
    vi.mocked(markerTrustFor).mockResolvedValue({
      error:
        "The local overlay cannot be read, so the marker-known-authors flag cannot be read. Cannot read environments (permission denied); fix its permissions, then rerun.",
    });
    const { run, runner, err } = harness();
    expect(await run()).toBe(1);
    expect(err()).toMatch(
      /overlay cannot be read.*fix its permissions, then rerun/,
    );
    expect(runner.run).not.toHaveBeenCalled();
    expect(lanes.readLanesInput).not.toHaveBeenCalled();
  });
});
