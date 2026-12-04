import { describe, expect, it } from "vitest";
import type { Terminals } from "../terminal/index.js";
import type { PaneRef } from "./panes-record.js";
import { labelsOf, launchOf, manualStep, relaunchOn } from "./panes-launch.js";

const SECRET = "hunter2-not-real";
const TOKEN = "ghp_" + "a".repeat(36);

describe("launchOf records a launch that carries no secret", () => {
  it("keeps the argv of a launch that names no secret", () => {
    expect(
      launchOf(["env", "KORE_ROLE=product-lead", "claude", "--agent", "lead"]),
    ).toEqual({
      argv: ["env", "KORE_ROLE=product-lead", "claude", "--agent", "lead"],
    });
  });

  it("keeps a brief that mentions a token in prose", () => {
    const argv = ["node", "harness.mjs", "session", "exec", "Rotate the token"];

    expect(launchOf(argv)).toEqual({ argv });
  });

  it("refuses a variable whose name says secret, naming the key and never its value", () => {
    const launch = launchOf(["env", `GH_TOKEN=${SECRET}`, "node"]);

    expect(launch).toEqual({ manual: expect.stringContaining("GH_TOKEN") });
    expect(JSON.stringify(launch)).not.toContain(SECRET);
  });

  it("refuses a flag whose name says secret, in either form", () => {
    expect(launchOf(["node", "--password", SECRET])).toEqual({
      manual: expect.stringContaining("--password"),
    });
    expect(launchOf(["node", `--api-key=${SECRET}`])).toEqual({
      manual: expect.stringContaining("--api-key"),
    });
  });

  it("refuses a token-shaped value anywhere in the launch, without echoing it", () => {
    const launch = launchOf(["sh", "-c", TOKEN]);

    expect(launch).toEqual({ manual: expect.any(String) });
    expect(JSON.stringify(launch)).not.toContain(TOKEN);
  });

  it("refuses a held launch, because restart would start it without its brief", () => {
    expect(
      launchOf([
        "node",
        "harness.mjs",
        "session",
        "exec",
        "--hold",
        "--role",
        "researcher",
      ]),
    ).toEqual({ manual: expect.stringContaining("held") });
  });

  it("refuses an age identity or an OpenBao token, which carry no name, without echoing them", () => {
    const age = `AGE-SECRET-KEY-1${"Q".repeat(58)}`;
    const bao = `hvs.${"b".repeat(24)}`;

    for (const value of [age, bao]) {
      const launch = launchOf(["node", "x", value]);
      expect(launch).toEqual({ manual: expect.any(String) });
      expect(JSON.stringify(launch)).not.toContain(value);
    }
  });
});

describe("launchOf refuses what it cannot record safely", () => {
  it("refuses a URL that carries a password, without echoing it", () => {
    const launch = launchOf([
      "git",
      "clone",
      `https://user:${SECRET}@example.com/repo`,
    ]);

    expect(launch).toEqual({ manual: expect.any(String) });
    expect(JSON.stringify(launch)).not.toContain(SECRET);
  });

  it("refuses an Authorization header, without echoing it", () => {
    const launch = launchOf(["curl", "-H", `Authorization: Bearer ${SECRET}`]);

    expect(launch).toEqual({ manual: expect.any(String) });
    expect(JSON.stringify(launch)).not.toContain(SECRET);
  });

  it("refuses a secret-named assignment hidden inside a flag value, without echoing it", () => {
    const launch = launchOf(["node", `--env=GH_TOKEN=${SECRET}`]);

    expect(launch).toEqual({ manual: expect.any(String) });
    expect(JSON.stringify(launch)).not.toContain(SECRET);
  });

  it("refuses a launch hc did not report", () => {
    expect(launchOf(undefined)).toEqual({
      manual: "hc reported no launch argv for this terminal",
    });
  });
});

describe("labelsOf keeps the labels a relaunch needs", () => {
  it("drops the labels hc itself sets, and keeps the session and user labels", () => {
    expect(
      labelsOf({
        "kore-session": "issue-1",
        "herdr.seen": "8",
        "herdr.space": "sp1",
        where: "plan19 / 1",
      }),
    ).toEqual({ "kore-session": "issue-1", where: "plan19 / 1" });
  });
});

const pane: PaneRef = {
  terminal: "t1",
  name: "issue-1",
  cwd: "/repo/.claude/worktrees/issue-1",
  labels: { "kore-session": "issue-1" },
  launch: { argv: ["node", "harness.mjs", "session", "exec"] },
};

describe("relaunchOn starts a recorded launch with hc run", () => {
  it("runs the recorded argv, name, folder and labels, and reports ok", async () => {
    const calls: unknown[] = [];
    const run: Terminals["run"] = (spec) => {
      calls.push(spec);
      return Promise.resolve({ id: "t9" });
    };

    const relaunch = relaunchOn({ run });

    expect(await relaunch(pane)).toEqual({ ok: true });
    expect(calls).toEqual([
      {
        argv: ["node", "harness.mjs", "session", "exec"],
        name: "issue-1",
        cwd: "/repo/.claude/worktrees/issue-1",
        labels: { "kore-session": "issue-1" },
      },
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
    });

    expect(await relaunch(pane)).toEqual({
      ok: false,
      cause: "hc is down (start the core)",
    });
  });

  it("counts a name a live terminal already holds as started, so a rerun does not stall", async () => {
    const relaunch = relaunchOn({
      run: () =>
        Promise.resolve({
          error: {
            kind: "name-taken",
            message: "a live terminal holds issue-1",
          },
        }),
    });

    expect(await relaunch(pane)).toEqual({ ok: true });
  });

  it("never runs a pane whose launch was refused, and names the manual step", async () => {
    const manual: PaneRef = {
      ...pane,
      launch: { manual: "its launch holds a secret in GH_TOKEN" },
    };
    let runs = 0;
    const relaunch = relaunchOn({
      run: () => {
        runs += 1;
        return Promise.resolve({ id: "t9" });
      },
    });

    expect(await relaunch(manual)).toEqual({
      ok: false,
      cause: "its launch holds a secret in GH_TOKEN",
    });
    expect(runs).toBe(0);
    expect(manualStep(manual)).toContain("harness session spawn");
    expect(manualStep(manual)).toContain(".kore/brief/issue-1.md");
    expect(manualStep(manual)).toContain(".kore/state/agent-panes/stop.json");
  });
});
