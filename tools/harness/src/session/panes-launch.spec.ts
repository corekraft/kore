import { describe, expect, it } from "vitest";
import type { Terminal, Terminals } from "../terminal/index.js";
import type { PaneRef } from "./panes-record.js";
import { launchOf, manualStep, relaunchOn } from "./panes-launch.js";

const BRIEF_PATH = "/repo/.kore/brief/issue-1.md";
const POINTER = `Your brief is longer than one command line can carry, so it is in ${BRIEF_PATH}. Read that file in full and do the work it describes.`;
const SHAPE = [
  "node",
  "/repo/skills/bin/harness.mjs",
  "session",
  "exec",
  "--role",
  "issue",
  "--model",
  "claude-sonnet-5-5",
  "--effort",
  "high",
  "--name",
  "issue-1",
];
const KNOWN = [...SHAPE, POINTER];
const INLINE_BRIEF = "Work the ticket and do not print the lead's notes";

describe("launchOf records only the known session exec shape", () => {
  it("keeps the argv of a session exec launch whose brief is in its brief file", () => {
    expect(launchOf(KNOWN)).toEqual({ argv: KNOWN });
  });

  it("marks a session exec launch with a short inline brief as manual, and records none of the brief", () => {
    const launch = launchOf([...SHAPE, INLINE_BRIEF]);

    expect(launch).toEqual({ manual: expect.stringContaining("session exec") });
    expect(JSON.stringify(launch)).not.toContain(INLINE_BRIEF);
  });

  it("marks a launch of any other shape as manual, even one with no secret in it", () => {
    const argv = ["env", "KORE_ROLE=lead", "claude", "--agent", "lead"];

    expect(launchOf(argv)).toEqual({
      manual: expect.stringContaining("not the known session exec shape"),
    });
  });

  it("marks a launch whose brief file names another session as manual", () => {
    const other = KNOWN.map((item) =>
      item === POINTER ? POINTER.replace("issue-1.md", "issue-2.md") : item,
    );

    expect(launchOf(other)).toEqual({ manual: expect.any(String) });
  });

  it("marks a launch with an extra argument as manual", () => {
    expect(launchOf([...KNOWN, "--extra"])).toEqual({
      manual: expect.any(String),
    });
  });

  it("marks a held launch as manual, because restart would start it without its brief", () => {
    expect(launchOf([...SHAPE, "--hold"])).toEqual({
      manual: expect.stringContaining("held"),
    });
  });

  it("marks a secret-named variable as manual without echoing its value, because only the known shape is recorded", () => {
    const secret = "hunter2-not-real";
    const launch = launchOf(["env", `GH_TOKEN=${secret}`, "node"]);

    expect(launch).toEqual({ manual: expect.any(String) });
    expect(JSON.stringify(launch)).not.toContain(secret);
  });

  it("refuses a launch hc did not report, and an empty one", () => {
    expect(launchOf(undefined)).toEqual({
      manual: "hc reported no launch argv for this terminal",
    });
    expect(launchOf([])).toEqual({
      manual: "hc reported no launch argv for this terminal",
    });
  });
});

const pane: PaneRef = {
  terminal: "t1",
  name: "issue-1",
  cwd: "/repo/.claude/worktrees/issue-1",
  labels: { "kore-session": "issue-1" },
  launch: { argv: KNOWN },
};

type RunSpy = { calls: unknown[]; run: Terminals["run"] };

function runSpy(result: Awaited<ReturnType<Terminals["run"]>>): RunSpy {
  const calls: unknown[] = [];
  return {
    calls,
    run: (spec) => {
      calls.push(spec);
      return Promise.resolve(result);
    },
  };
}

function liveTerminal(id: string, state: Terminal["state"] = "live"): Terminal {
  return {
    id,
    state,
    labels: { "kore-session": "issue-1" },
    cwd: "/repo/.claude/worktrees/issue-1",
  };
}

const noList: Terminals["list"] = () => Promise.resolve([]);
const noGet: Terminals["get"] = () =>
  Promise.resolve({ error: { kind: "not-found", message: "no terminal" } });

describe("relaunchOn starts a recorded launch with hc run", () => {
  it("runs the recorded argv, name, folder and labels, and reports the new terminal id", async () => {
    const spy = runSpy({ id: "t9" });
    const relaunch = relaunchOn({ run: spy.run, get: noGet, list: noList });

    expect(await relaunch(pane, undefined)).toEqual({
      ok: true,
      terminal: "t9",
    });
    expect(spy.calls).toEqual([
      {
        argv: KNOWN,
        name: "issue-1",
        cwd: "/repo/.claude/worktrees/issue-1",
        labels: { "kore-session": "issue-1" },
      },
    ]);
  });

  it("restores the parent when hc still has it live, so the pane stays under it", async () => {
    const spy = runSpy({ id: "t9" });
    const relaunch = relaunchOn({
      run: spy.run,
      get: () => Promise.resolve(liveTerminal("p1")),
      list: noList,
    });

    expect(await relaunch(pane, "p1")).toEqual({ ok: true, terminal: "t9" });
    expect(spy.calls).toEqual([expect.objectContaining({ parent: "p1" })]);
  });

  it("starts the pane without its parent when hc no longer has the parent live, and says so", async () => {
    const spy = runSpy({ id: "t9" });
    const relaunch = relaunchOn({
      run: spy.run,
      get: () => Promise.resolve(liveTerminal("p1", "finished")),
      list: noList,
    });

    expect(await relaunch(pane, "p1")).toEqual({
      ok: true,
      terminal: "t9",
      unparented:
        "its parent p1 is not live, and hc starts a child only under a live parent",
    });
    expect(spy.calls).toEqual([
      expect.not.objectContaining({ parent: expect.anything() }),
    ]);
  });
});

describe("relaunchOn reports what hc refuses and what it never runs", () => {
  it("reports hc's refusal as the cause, with its hint", async () => {
    const relaunch = relaunchOn({
      run: () =>
        Promise.resolve({
          error: {
            kind: "unavailable",
            message: "hc is down",
            hint: "start the core",
          },
        }),
      get: noGet,
      list: noList,
    });

    expect(await relaunch(pane, undefined)).toEqual({
      ok: false,
      cause: "hc is down (start the core)",
    });
  });

  it("counts a name held by a live terminal with this pane's session label and folder as started, and rebinds to that terminal", async () => {
    const relaunch = relaunchOn({
      run: () =>
        Promise.resolve({
          error: {
            kind: "name-taken",
            message: "a live terminal holds issue-1",
          },
        }),
      get: noGet,
      list: () => Promise.resolve([liveTerminal("t7")]),
    });

    expect(await relaunch(pane, undefined)).toEqual({
      ok: true,
      terminal: "t7",
    });
  });
});

describe("relaunchOn does not start a recorded pane that is already live", () => {
  it("runs nothing when the pane's terminal is live, and reports it started on that terminal", async () => {
    const spy = runSpy({ id: "t9" });
    const relaunch = relaunchOn(
      {
        run: spy.run,
        get: noGet,
        list: () => Promise.resolve([liveTerminal("t7")]),
      },
      true,
    );

    expect(await relaunch(pane, undefined)).toEqual({
      ok: true,
      terminal: "t7",
    });
    expect(spy.calls).toEqual([]);
  });

  it("starts the pane when the only terminal holding its name has finished", async () => {
    const spy = runSpy({ id: "t9" });
    const relaunch = relaunchOn({
      run: spy.run,
      get: noGet,
      list: () => Promise.resolve([liveTerminal("t7", "finished")]),
    });

    expect(await relaunch(pane, undefined)).toEqual({
      ok: true,
      terminal: "t9",
    });
    expect(spy.calls).toHaveLength(1);
  });

  it("refuses to start the pane when hc cannot say whether it is live, and names the cause", async () => {
    const spy = runSpy({ id: "t9" });
    const relaunch = relaunchOn(
      {
        run: spy.run,
        get: noGet,
        list: () =>
          Promise.resolve({
            error: { kind: "unavailable", message: "hc is not running" },
          }),
      },
      true,
    );

    expect(await relaunch(pane, undefined)).toEqual({
      ok: false,
      cause: "hc is not running",
    });
    expect(spy.calls).toEqual([]);
  });
});

describe("relaunchOn refuses a name that another terminal holds", () => {
  it("refuses a name held by a terminal in another folder, and names the fix", async () => {
    const elsewhere = { ...liveTerminal("t7"), cwd: "/repo/other" };
    const relaunch = relaunchOn({
      run: () =>
        Promise.resolve({
          error: {
            kind: "name-taken",
            message: "a live terminal holds issue-1",
          },
        }),
      get: noGet,
      list: () => Promise.resolve([elsewhere]),
    });

    expect(await relaunch(pane, undefined)).toEqual({
      ok: false,
      cause: expect.stringContaining("hc ls --all"),
    });
  });

  it("refuses a name held by a terminal whose session label is another name", async () => {
    const other = {
      ...liveTerminal("t7"),
      labels: { "kore-session": "issue-2" },
    };
    const relaunch = relaunchOn({
      run: () =>
        Promise.resolve({
          error: {
            kind: "name-taken",
            message: "a live terminal holds issue-1",
          },
        }),
      get: noGet,
      list: () => Promise.resolve([other]),
    });

    expect(await relaunch(pane, undefined)).toEqual({
      ok: false,
      cause: expect.stringContaining("kore-session label and folder"),
    });
  });

  it("never runs a pane whose launch was refused, and names the manual step", async () => {
    const manual: PaneRef = {
      ...pane,
      launch: { manual: "its launch is not the known session exec shape" },
    };
    const spy = runSpy({ id: "t9" });
    const relaunch = relaunchOn({ run: spy.run, get: noGet, list: noList });

    expect(await relaunch(manual, undefined)).toEqual({
      ok: false,
      cause: "its launch is not the known session exec shape",
    });
    expect(spy.calls).toEqual([]);
    expect(manualStep(manual)).toContain("harness session spawn");
    expect(manualStep(manual)).toContain(".kore/brief/issue-1.md");
    expect(manualStep(manual)).toContain(".kore/state/agent-panes/stop.json");
  });
});

describe("relaunchOn with the reboot-window flag off runs a recorded launch as main does", () => {
  it("runs the recorded launch even when a live terminal already holds the pane's name", async () => {
    const spy = runSpy({ id: "t9" });
    const relaunch = relaunchOn({
      run: spy.run,
      get: noGet,
      list: () => Promise.resolve([liveTerminal("t7")]),
    });

    const result = await relaunch(pane, undefined);

    expect(result).toEqual({ ok: true, terminal: "t9" });
    expect(spy.calls).toHaveLength(1);
  });
});
