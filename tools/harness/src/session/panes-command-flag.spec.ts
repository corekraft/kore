import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  mainRoot,
  type CliDeps,
  type CommandContext,
} from "../runtime/index.js";
import {
  briefFileOn,
  kernelRebootOn,
  restartPanes,
  stopPanes,
} from "./panes-core.js";
import { relaunchOn } from "./panes-launch.js";
import { panes } from "./panes.js";

vi.mock("./panes-core.js", () => ({
  stopPanes: vi.fn(),
  restartPanes: vi.fn(),
  kernelRebootOn: vi.fn(),
  briefFileOn: vi.fn(),
}));

vi.mock("./panes-launch.js", () => ({
  manualReason: vi.fn(),
  manualStep: vi.fn(),
  relaunchOn: vi.fn(),
}));

vi.mock("./panes-record.js", () => ({
  briefPathOf: vi.fn(
    (root: string, name: string) => `${root}/.kore/brief/${name}.md`,
  ),
  fileStopStore: vi.fn(() => ({})),
  stopRecordPath: vi.fn(() => "/repo/.kore/state/agent-panes/stop.json"),
}));

vi.mock("../runtime/index.js", () => ({ mainRoot: vi.fn() }));

vi.mock("./backend.js", () => ({ terminalsFor: vi.fn(() => ({})) }));

vi.mock("./registry.js", () => ({
  SessionRegistry: { open: vi.fn(() => Promise.resolve({ rebind: vi.fn() })) },
}));

const EMPTY_STOP = { stopped: [], kept: [] };
const EMPTY_RESTART = {
  started: [],
  manual: [],
  unparented: [],
  remaining: [],
};

function contextWith(
  options: CommandContext["options"] = {},
  fs: object = {},
): CommandContext {
  const deps = {
    env: { KORE_ROOT: "/repo" },
    cwd: "/work",
    root: () => Promise.reject(new Error("no checkout")),
    runner: {},
    fs,
    clock: { now: () => new Date(0), sleep: () => Promise.resolve() },
    stdout: vi.fn(),
    stderr: vi.fn(),
  } as unknown as CliDeps;
  return { json: false, options, deps };
}

beforeEach(() => {
  vi.mocked(mainRoot).mockReset();
  vi.mocked(mainRoot).mockResolvedValue("/repo");
  vi.mocked(kernelRebootOn).mockReset();
  vi.mocked(briefFileOn).mockReset();
  vi.mocked(stopPanes).mockReset();
  vi.mocked(restartPanes).mockReset();
  vi.mocked(relaunchOn).mockReset();
});

describe("stop takes the reboot-window flag from the vps overlay of the main checkout", () => {
  it("reads kernel-reboot-in-window from the main checkout's overlay", async () => {
    vi.mocked(kernelRebootOn).mockResolvedValueOnce(false);
    vi.mocked(stopPanes).mockResolvedValueOnce(EMPTY_STOP);

    await panes.stop.run(contextWith({ yes: true }));

    expect(kernelRebootOn).toHaveBeenCalledWith(expect.anything(), "/repo");
  });

  it("passes rebootWindow false to the stop while the flag is off, so stop stops every live pane as on main", async () => {
    vi.mocked(kernelRebootOn).mockResolvedValueOnce(false);
    vi.mocked(stopPanes).mockResolvedValueOnce(EMPTY_STOP);

    await panes.stop.run(contextWith({ yes: true }));

    expect(stopPanes).toHaveBeenCalledWith(
      expect.objectContaining({ rebootWindow: false }),
    );
  });

  it("passes rebootWindow true to the stop while the flag is on", async () => {
    vi.mocked(kernelRebootOn).mockResolvedValueOnce(true);
    vi.mocked(stopPanes).mockResolvedValueOnce(EMPTY_STOP);

    await panes.stop.run(contextWith({ yes: true }));

    expect(stopPanes).toHaveBeenCalledWith(
      expect.objectContaining({ rebootWindow: true }),
    );
  });
});

describe("restart takes the reboot-window flag from the vps overlay of the main checkout", () => {
  it("passes reuseLive false to the relaunch while the flag is off, so restart runs each recorded launch as on main", async () => {
    vi.mocked(kernelRebootOn).mockResolvedValueOnce(false);
    vi.mocked(restartPanes).mockResolvedValueOnce(EMPTY_RESTART);

    await panes.restart.run(contextWith());

    expect(relaunchOn).toHaveBeenCalledWith(expect.anything(), false);
  });

  it("passes reuseLive true to the relaunch while the flag is on", async () => {
    vi.mocked(kernelRebootOn).mockResolvedValueOnce(true);
    vi.mocked(restartPanes).mockResolvedValueOnce(EMPTY_RESTART);

    await panes.restart.run(contextWith());

    expect(relaunchOn).toHaveBeenCalledWith(expect.anything(), true);
  });
});

describe("stop writes a pane's brief to its brief file only while the panes-stop-brief-file flag is on", () => {
  it("passes no brief writer to the stop while the flag is off, so stop records each pane as on main", async () => {
    vi.mocked(briefFileOn).mockResolvedValueOnce(false);
    vi.mocked(stopPanes).mockResolvedValueOnce(EMPTY_STOP);

    await panes.stop.run(contextWith({ yes: true }));

    const ports = vi.mocked(stopPanes).mock.calls[0]?.[0];
    expect(ports?.writeBrief).toBeUndefined();
  });

  it("passes a brief writer that writes to the brief file of the main checkout while the flag is on", async () => {
    const writeFile = vi.fn(() => Promise.resolve());
    vi.mocked(briefFileOn).mockResolvedValueOnce(true);
    vi.mocked(stopPanes).mockResolvedValueOnce(EMPTY_STOP);

    await panes.stop.run(contextWith({ yes: true }, { writeFile }));

    expect(briefFileOn).toHaveBeenCalledWith(expect.anything(), "/repo");
    const ports = vi.mocked(stopPanes).mock.calls[0]?.[0];
    expect(await ports?.writeBrief?.("issue-1", "the brief")).toBe(
      "/repo/.kore/brief/issue-1.md",
    );
    expect(writeFile).toHaveBeenCalledExactlyOnceWith(
      "/repo/.kore/brief/issue-1.md",
      "the brief",
    );
  });
});
