import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PaneRef } from "./panes-record.js";
import { stopPanes, type StopPorts } from "./panes-core.js";
import { panes, runStop, type PaneOutput } from "./panes.js";
import { stopHelp } from "./panes-help.js";
import { clock, fakeTerminals, memoryStore } from "./panes-support.js";

vi.mock("./panes-core.js", () => ({
  stopPanes: vi.fn(),
  restartPanes: vi.fn(),
}));

vi.mock("./panes-launch.js", () => ({
  manualReason: vi.fn(),
  manualStep: vi.fn(),
}));

vi.mock("../runtime/index.js", () => ({ mainRoot: vi.fn() }));

vi.mock("./backend.js", () => ({ terminalsFor: vi.fn(() => ({})) }));

vi.mock("./panes-record.js", () => ({
  fileStopStore: vi.fn(() => ({})),
  stopRecordPath: vi.fn(() => "/repo/.kore/state/agent-panes/stop.json"),
}));

vi.mock("./registry.js", () => ({
  SessionRegistry: { open: vi.fn(() => Promise.resolve({ rebind: vi.fn() })) },
}));

const relaunchable = (name: string): PaneRef => ({
  terminal: `${name}-id`,
  name,
  cwd: `/repo/.claude/worktrees/${name}`,
  labels: { "kore-session": name },
  launch: { argv: ["node", "harness.mjs"] },
});

function collect() {
  const out: string[] = [];
  const err: string[] = [];
  const output: PaneOutput = {
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
  };
  return { output, out: () => out.join(""), err: () => err.join("") };
}

const stopPorts: StopPorts = {
  terminals: fakeTerminals([]).ports,
  store: memoryStore().store,
  now: clock,
  consent: true,
};

beforeEach(() => {
  vi.mocked(stopPanes).mockReset();
});

describe("runStop names each pane notified and each pane that finished in the window", () => {
  it("names each notified pane, and the pane that finished during the grace period as not stopped", async () => {
    vi.mocked(stopPanes).mockResolvedValueOnce({
      stopped: [relaunchable("issue-2")],
      kept: [],
      notified: [relaunchable("issue-1"), relaunchable("issue-2")],
      finished: [relaunchable("issue-1")],
    });
    const printed = collect();

    const code = await runStop(printed.output, false, stopPorts);

    expect(code).toBe(0);
    expect(printed.out()).toBe(
      "notified issue-1 (issue-1-id)\nnotified issue-2 (issue-2-id)\nstopped issue-2 (issue-2-id)\nfinished during the grace period: issue-1 (issue-1-id), so it was not stopped\n",
    );
  });

  it("reports the notified and finished panes under --json", async () => {
    vi.mocked(stopPanes).mockResolvedValueOnce({
      stopped: [],
      kept: [],
      notified: [relaunchable("issue-1")],
      finished: [relaunchable("issue-1")],
    });
    const printed = collect();

    await runStop(printed.output, true, stopPorts);

    expect(JSON.parse(printed.out())).toMatchObject({
      notified: [expect.objectContaining({ name: "issue-1" })],
      finished: [expect.objectContaining({ name: "issue-1" })],
    });
  });
});

describe("the stop command takes the window flag, and documents it", () => {
  it("takes --window as a boolean flag and names the window in its help", () => {
    expect(panes.stop.options).toHaveProperty("window", "boolean");
    expect(panes.stop.help.flags).toHaveProperty("window");
    expect(panes.stop.help.purpose).toContain("--window");
  });
});

describe("runStop says what to do when a window stop fails before any kill", () => {
  it("says nothing was stopped and names the rerun of the window stop", async () => {
    vi.mocked(stopPanes).mockResolvedValueOnce({
      stopped: [],
      kept: [],
      notified: [relaunchable("issue-1")],
      finished: [],
      failed: { pane: relaunchable("issue-1"), cause: "hc refused the notice" },
    });
    const printed = collect();

    const code = await runStop(printed.output, false, stopPorts);

    expect(code).toBe(1);
    expect(printed.err()).toContain("Nothing was stopped");
    expect(printed.err()).toContain("rerun harness panes stop --window");
    expect(printed.err()).not.toContain("harness panes restart");
  });
});

describe("the stop summary and help say what the playbook calls", () => {
  it("names the window in the summary, and says the playbook has not yet been changed to pass --window", () => {
    expect(panes.stop.summary).toContain("--window");
    expect(stopHelp.when).toContain(
      "has not yet been changed to pass --window",
    );
  });
});

describe("the stop help does not tell a session to close a pane it did not start", () => {
  it("leaves a pane a session did not start for its creator to close", () => {
    expect(stopHelp.whenNot).toContain("left for its creator to close");
    expect(stopHelp.whenNot).not.toMatch(
      /a pane you did not start, outside the window/,
    );
  });
});
