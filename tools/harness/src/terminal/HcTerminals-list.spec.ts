import { describe, expect, it, vi, type Mock } from "vitest";
import type { RunResult, Runner } from "../runtime/index.js";
import { HC_0_1_21 } from "./hc-0.1.21.fixtures.js";
import { HcTerminals } from "./HcTerminals.js";
import { failed, ok, scripted } from "./hc-terminals-support.js";

vi.mock("./hc-version.js", () => ({
  checkHcVersion: vi.fn(async () => undefined),
}));
vi.mock("./hc-shapes.js", () => ({
  isHcList: vi.fn(() => true),
  isHcRead: vi.fn(() => true),
  isHcRemoved: vi.fn(() => true),
  isHcTerminal: vi.fn(() => true),
  isHcWait: vi.fn(() => true),
  isJsonObject: vi.fn(() => true),
}));
vi.mock("./hc-argv.js", () => ({ refuseRun: vi.fn(() => undefined) }));
vi.mock("./hc-errors.js", () => ({
  hcFailure: vi.fn((verb: string, result: RunResult) => ({
    error: {
      kind: "unavailable",
      message: "hc " + verb + " exited with code " + result.code,
    },
  })),
  unfinishedWait: vi.fn((reason: string, timeoutMs: number) => ({
    error: {
      kind: reason === "message" ? "woke" : "timeout",
      message: "unfinished " + reason + " after " + timeoutMs + " ms",
    },
  })),
}));
vi.mock("./port.js", () => ({
  terminalError: vi.fn((kind: string, message: string, hint?: string) => ({
    error: { kind, message, hint },
  })),
}));

const unused = { lines: vi.fn() };

function hc(
  runner: Runner,
  env: Record<string, string | undefined> = {},
): HcTerminals {
  return new HcTerminals({ runner, env, lines: unused });
}

const argvs = (runner: { run: Mock }) =>
  runner.run.mock.calls.map((call) => call[1] as string[]);

const AGENT_ROWS = JSON.stringify({
  hidden_finished: 0,
  terminals: [
    {
      address: "kore-agents/t938",
      agent: "claude-code",
      cwd: "/w",
      name: "factory-lead",
      state: "live",
      status: { app: "claude-code", state: "working" },
      turn: 0,
    },
    {
      address: "t26z",
      agent: "claude-code",
      cwd: "/w",
      name: "frontier-mac",
      state: "live",
      status: { app: "claude-code", msg: "Waiting", state: "idle" },
      turn: 0,
    },
    {
      address: "t8k2",
      agent: "node",
      cwd: "/w",
      name: "main-sync",
      state: "live",
      turn: 0,
    },
  ],
});

describe("HcTerminals: list without labels", () => {
  it("keeps the status that an hc ls row of an agent terminal carries, so a live count sees it", async () => {
    const runner = scripted(ok(AGENT_ROWS));
    const listed = await hc(runner).list({ withoutLabels: true });
    expect(
      Array.isArray(listed) && listed.map((t) => [t.id, t.status ?? "none"]),
    ).toEqual([
      ["kore-agents/t938", "working"],
      ["t26z", "idle"],
      ["t8k2", "none"],
    ]);
  });

  it("reads one hc ls and no terminal one by one, so a count costs one hc call", async () => {
    const runner = scripted(ok(HC_0_1_21.list));
    const listed = await hc(runner).list({ withoutLabels: true });
    expect(argvs(runner)).toEqual([["ls", "--json", "--all"]]);
    expect(Array.isArray(listed) && listed.map((t) => [t.id, t.state])).toEqual(
      [
        ["t1", "live"],
        ["t2", "live"],
        ["t3", "live"],
        ["t4", "live"],
      ],
    );
  });

  it("does not fail when a terminal ends between the listing and the count", async () => {
    const runner = scripted(
      ok(HC_0_1_21.list),
      failed(1, "no terminal t2"),
    );
    const listed = await hc(runner).list({ withoutLabels: true });
    expect(Array.isArray(listed) && listed.map((t) => t.id)).toEqual([
      "t1",
      "t2",
      "t3",
      "t4",
    ]);
    expect(runner.run).toHaveBeenCalledTimes(1);
  });

  it("fails with that error on the labelled listing, which reads each terminal", async () => {
    const runner = scripted(
      ok(HC_0_1_21.list),
      failed(1, "no terminal t2"),
    );
    expect(await hc(runner).list()).toEqual({
      error: { kind: "unavailable", message: "hc get exited with code 1" },
    });
  });

  it("still keeps only the children of the parent asked for", async () => {
    const runner = scripted(ok(HC_0_1_21.list));
    const listed = await hc(runner).list({
      withoutLabels: true,
      childrenOf: "t1",
    });
    expect(Array.isArray(listed) && listed.map((t) => t.id)).toEqual([
      "t2",
      "t3",
      "t4",
    ]);
  });
});
