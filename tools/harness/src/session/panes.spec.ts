import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PaneRef } from "./panes-record.js";
import {
  restartPanes,
  stopPanes,
  type RestartPorts,
  type StopPorts,
} from "./panes-core.js";
import {
  consentOf,
  panes,
  runRestart,
  runStop,
  type PaneOutput,
} from "./panes.js";
import { manualReason, manualStep } from "./panes-launch.js";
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

const manualPane = (name: string): PaneRef => ({
  ...relaunchable(name),
  launch: { manual: "its launch holds a secret in GH_TOKEN" },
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

const restartPorts: RestartPorts = {
  store: memoryStore().store,
  relaunch: (pane) =>
    Promise.resolve({ ok: true, terminal: `${pane.name}-new` }),
  rebind: () => Promise.resolve(),
};

beforeEach(() => {
  vi.mocked(stopPanes).mockReset();
  vi.mocked(restartPanes).mockReset();
  vi.mocked(manualReason).mockReset();
  vi.mocked(manualStep).mockReset();
  vi.mocked(manualStep).mockReturnValue(
    "start the pane by hand with the launch it had, then remove its entry from .kore/state/agent-panes/stop.json in the main checkout",
  );
});

const holdsSecret = "its launch sets GH_TOKEN, a secret-named variable";

describe("runStop prints each pane it stopped", () => {
  it("names each stopped pane and exits 0", async () => {
    vi.mocked(stopPanes).mockResolvedValueOnce({
      stopped: [relaunchable("issue-1"), relaunchable("issue-2")],
      kept: [],
    });
    const printed = collect();

    const code = await runStop(printed.output, false, stopPorts);

    expect(code).toBe(0);
    expect(printed.out()).toBe(
      "stopped issue-1 (issue-1-id)\nstopped issue-2 (issue-2-id)\n",
    );
    expect(printed.err()).toBe("");
  });

  it("says no pane was stopped when none is live, and exits 0", async () => {
    vi.mocked(stopPanes).mockResolvedValueOnce({ stopped: [], kept: [] });
    const printed = collect();

    const code = await runStop(printed.output, false, stopPorts);

    expect(code).toBe(0);
    expect(printed.out()).toBe("no agent pane was live, so none was stopped\n");
  });
});

describe("runStop names the pane it keeps and the pane it cannot stop", () => {
  it("names the pane it keeps because it runs from that terminal, and exits 0", async () => {
    vi.mocked(stopPanes).mockResolvedValueOnce({
      stopped: [],
      kept: [relaunchable("issue-1")],
    });
    const printed = collect();

    const code = await runStop(printed.output, false, stopPorts);

    expect(code).toBe(0);
    expect(printed.out()).toBe(
      "kept issue-1 (issue-1-id): it is the terminal this command runs from, so it is not stopped\n",
    );
  });

  it("names the pane that cannot be stopped on stderr and exits 1", async () => {
    vi.mocked(stopPanes).mockResolvedValueOnce({
      stopped: [relaunchable("issue-1")],
      kept: [],
      failed: {
        pane: relaunchable("issue-2"),
        cause: "hc refused to kill issue-2-id",
      },
    });
    const printed = collect();

    const code = await runStop(printed.output, false, stopPorts);

    expect(code).toBe(1);
    expect(printed.out()).toBe("stopped issue-1 (issue-1-id)\n");
    expect(printed.err()).toContain(
      "cannot stop issue-2 (issue-2-id): hc refused to kill issue-2-id",
    );
  });

  it("prints a refusal on stderr with exit 1, and stops nothing", async () => {
    vi.mocked(stopPanes).mockResolvedValueOnce({
      refused: "stop would stop issue-1; rerun with --yes",
    });
    const printed = collect();

    const code = await runStop(printed.output, false, stopPorts);

    expect(code).toBe(1);
    expect(printed.out()).toBe("");
    expect(printed.err()).toBe("stop would stop issue-1; rerun with --yes\n");
  });

  it("names a pane stopped without a relaunchable launch, with the manual step, and exits 0", async () => {
    vi.mocked(stopPanes).mockResolvedValueOnce({
      stopped: [manualPane("issue-1")],
      kept: [],
    });
    vi.mocked(manualReason).mockReturnValueOnce(holdsSecret);
    const printed = collect();

    const code = await runStop(printed.output, false, stopPorts);

    expect(code).toBe(0);
    expect(printed.out()).toContain(
      `not relaunchable: issue-1 (issue-1-id): ${holdsSecret}`,
    );
    expect(printed.out()).toContain("by hand");
  });
});

describe("runStop reports the stop as JSON", () => {
  it("prints one JSON object with the stopped and kept panes under --json", async () => {
    vi.mocked(stopPanes).mockResolvedValueOnce({
      stopped: [relaunchable("issue-1")],
      kept: [relaunchable("issue-2")],
    });
    const printed = collect();

    await runStop(printed.output, true, stopPorts);

    expect(JSON.parse(printed.out())).toEqual({
      stopped: [{ terminal: "issue-1-id", name: "issue-1" }],
      kept: [{ terminal: "issue-2-id", name: "issue-2" }],
      notRelaunchable: [],
    });
  });
});

describe("runRestart prints each pane it started", () => {
  it("names each started pane and exits 0", async () => {
    vi.mocked(restartPanes).mockResolvedValueOnce({
      started: [relaunchable("issue-1"), relaunchable("issue-2")],
      manual: [],
      unparented: [],
      remaining: [],
    });
    const printed = collect();

    const code = await runRestart(printed.output, false, restartPorts);

    expect(code).toBe(0);
    expect(printed.out()).toBe("started issue-1\nstarted issue-2\n");
  });

  it("names a pane that started without its parent, and still exits 0", async () => {
    vi.mocked(restartPanes).mockResolvedValueOnce({
      started: [relaunchable("issue-1")],
      manual: [],
      unparented: [
        {
          pane: relaunchable("issue-1"),
          cause: "its parent t9 is not live",
        },
      ],
      remaining: [],
    });
    const printed = collect();

    const code = await runRestart(printed.output, false, restartPorts);

    expect(code).toBe(0);
    expect(printed.out()).toBe(
      "started issue-1, without its parent: its parent t9 is not live\n",
    );
  });

  it("says nothing was recorded when there is no stop record, and exits 0", async () => {
    vi.mocked(restartPanes).mockResolvedValueOnce({
      started: [],
      manual: [],
      unparented: [],
      remaining: [],
    });
    const printed = collect();

    const code = await runRestart(printed.output, false, restartPorts);

    expect(code).toBe(0);
    expect(printed.out()).toBe(
      "the stop record lists no agent pane, so none was started\n",
    );
  });

  it("names a pane that needs a manual step, and exits 1", async () => {
    vi.mocked(restartPanes).mockResolvedValueOnce({
      started: [],
      manual: [manualPane("issue-1")],
      unparented: [],
      remaining: [manualPane("issue-1")],
    });
    vi.mocked(manualReason).mockReturnValueOnce(holdsSecret);
    const printed = collect();

    const code = await runRestart(printed.output, false, restartPorts);

    expect(code).toBe(1);
    expect(printed.err()).toContain(`not relaunched: issue-1: ${holdsSecret}`);
    expect(printed.err()).toContain("by hand");
  });
});

describe("runRestart names the pane that failed, and what stays in the record", () => {
  it("names the pane that cannot start, counts those kept in the record, and exits 1", async () => {
    vi.mocked(restartPanes).mockResolvedValueOnce({
      started: [],
      manual: [],
      unparented: [],
      failed: { pane: relaunchable("issue-1"), cause: "no launch" },
      remaining: [relaunchable("issue-1"), relaunchable("issue-2")],
    });
    const printed = collect();

    const code = await runRestart(printed.output, false, restartPorts);

    expect(code).toBe(1);
    expect(printed.err()).toContain(
      "cannot start issue-1: no launch. 2 pane(s) stay in the stop record",
    );
  });

  it("prints the started, unparented, remaining and failed panes as one JSON object under --json", async () => {
    vi.mocked(restartPanes).mockResolvedValueOnce({
      started: [relaunchable("issue-1")],
      manual: [],
      unparented: [{ pane: relaunchable("issue-1"), cause: "no parent" }],
      failed: { pane: relaunchable("issue-2"), cause: "no launch" },
      remaining: [relaunchable("issue-2")],
    });
    const printed = collect();

    await runRestart(printed.output, true, restartPorts);

    expect(JSON.parse(printed.out())).toEqual({
      started: ["issue-1"],
      notRelaunchable: [],
      unparented: [{ name: "issue-1", cause: "no parent" }],
      remaining: ["issue-2"],
      failed: { name: "issue-2", cause: "no launch" },
    });
  });

  it("prints a refusal from an unreadable record on stderr with exit 1", async () => {
    vi.mocked(restartPanes).mockResolvedValueOnce({
      refused: "the stop record is not JSON (/repo/stop.json)",
    });
    const printed = collect();

    const code = await runRestart(printed.output, false, restartPorts);

    expect(code).toBe(1);
    expect(printed.err()).toBe(
      "the stop record is not JSON (/repo/stop.json)\n",
    );
  });
});

describe("the panes commands", () => {
  it("are stop and restart, each with help that names the reboot", () => {
    expect(Object.keys(panes)).toEqual(["stop", "restart"]);
    expect(panes.stop.help.when).toContain("reboot");
    expect(panes.restart.help.when).toContain("reboot");
  });

  it("read consent only from an explicit --yes", () => {
    expect(consentOf({ yes: true })).toBe(true);
    expect(consentOf({})).toBe(false);
    expect(consentOf({ yes: "true" })).toBe(false);
  });

  it("make stop take a --yes consent flag, and document it", () => {
    expect(panes.stop.options).toEqual({ yes: "boolean", window: "boolean" });
    expect(panes.stop.help.flags).toHaveProperty("yes");
  });
});
