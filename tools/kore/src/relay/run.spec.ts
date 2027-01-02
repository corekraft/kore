import { describe, expect, it } from "vitest";
import type { Runner } from "../runtime/index.js";
import { relayTick, type RelayDeps, type RelayRunInput } from "./run.js";

const owner = "junners";
const user = { login: owner, type: "User" };
const sub = (number: number, state: string, reason?: string) => ({ number, title: `slice ${number}`, state, state_reason: reason, user });
const answers: Record<string, unknown> = {
  "issues/100/sub_issues": [sub(10200, "closed", "completed"), sub(10201, "open")],
  "issues/10201/dependencies/blocked_by": [{ number: 10200, title: "slice 10200", state: "closed" }],
  "issues/100": { title: "goal", body: "The goal brief." },
  "issues/10201": { title: "slice 10201", body: "Build the slice." },
};

function fakeRunner(): { runner: Runner; starts: () => number } {
  let starts = 0;
  const runner: Runner = {
    async run(command, args) {
      const path = String(args[1]).replace("repos/corekraft/kore/", "").split("?")[0] ?? "";
      if (command === "gh") {
        if (!(path in answers)) {
          throw new Error(`fake gh has no answer for ${path}`);
        }
        return { stdout: JSON.stringify(answers[path]), stderr: "", code: 0 };
      }
      if (command !== "hc") {
        return { stdout: "", stderr: "", code: 0 };
      }
      if (args[0] !== "run") {
        return { stdout: '{"terminals":[]}', stderr: "", code: 0 };
      }
      starts += 1;
      return { stdout: '{"address":"t7"}', stderr: "", code: 0 };
    },
  };
  return { runner, starts: () => starts };
}

function deps(runner: Runner): RelayDeps {
  let stored: string | undefined;
  return {
    runner,
    state: {
      async read() {
        return stored;
      },
      async write(text) {
        stored = text;
      },
    },
    async readHandoff() {
      return undefined;
    },
  };
}

const input: RelayRunInput = { goal: 100, owner, limit: 8, repoRoot: "/repo" };

describe("relayTick", () => {
  it("starts one turn for a slice that a finish frees, even when the finish shows twice", async () => {
    const { runner, starts } = fakeRunner();
    const relay = deps(runner);

    const first = await relayTick(input, relay);
    const second = await relayTick(input, relay);

    expect(first.started).toEqual([{ slice: 10201, turn: 1, terminal: "t7" }]);
    expect(second.started).toEqual([]);
    expect(starts()).toBe(1);
  });
});
