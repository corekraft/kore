import { describe, expect, it } from "vitest";
import type { RunOptions, Runner } from "../runtime/index.js";
import { startTurn } from "./start-turn.js";

interface Call {
  command: string;
  args: readonly string[];
  options?: RunOptions | undefined;
}

function fakeRunner(answer: (call: Call) => string): {
  runner: Runner;
  calls: Call[];
} {
  const calls: Call[] = [];
  const runner: Runner = {
    async run(command, args, options) {
      const call: Call = { command, args: [...args], options };
      calls.push(call);
      return { stdout: answer(call), stderr: "", code: 0 };
    },
  };
  return { runner, calls };
}

function hcAnswer(call: Call, listed = '{"terminals":[]}'): string {
  if (call.command === "git") {
    return "";
  }
  return call.args[0] === "ls" ? listed : '{"address":"t7","state":"live"}';
}

const FOLDER = "/repo/.claude/worktrees/wayfinder-10045";
const BRANCH = "wayfinder/slice-10045";
const MODEL = "claude-haiku-5-5";
const PACKET = "Do the slice and write the handoff.";
const INPUT = {
  slice: "10045",
  model: MODEL,
  packet: PACKET,
  program: ["claude"] as const,
  repoRoot: "/repo",
};

describe("startTurn starts one turn of a slice", () => {
  it("starts one turn with its name, folder, model and packet", async () => {
    const { runner, calls } = fakeRunner(hcAnswer);

    const result = await startTurn(INPUT, runner);

    expect(result).toEqual({
      terminal: "t7",
      name: "wayfinder-10045",
      folder: FOLDER,
      branch: BRANCH,
    });
    const commands = calls.map((call) =>
      [call.command, ...call.args].join(" "),
    );
    expect(commands).toEqual([
      "hc ls --json --label kore-slice=10045",
      `git worktree add -b ${BRANCH} ${FOLDER} origin/main`,
      `hc run --json --bg --name wayfinder-10045 --cwd ${FOLDER} --label kore-slice=10045 --label model=${MODEL} -- claude --model ${MODEL} ${PACKET}`,
    ]);
    expect(calls[1]?.options).toEqual({ cwd: "/repo" });
  });
});

describe("startTurn decides whether a slice may start", () => {
  it("refuses a second start of a slice that has a live terminal, and makes no worktree", async () => {
    const live = '{"terminals":[{"address":"t3","state":"live"}]}';
    const { runner, calls } = fakeRunner((call) => hcAnswer(call, live));

    const result = await startTurn(INPUT, runner);

    expect(result).toEqual({
      error: expect.stringMatching(/live terminal t3.*hc kill t3/),
    });
    expect(calls.map((call) => call.command)).toEqual(["hc"]);
  });

  it("starts a slice again when its earlier terminal has finished", async () => {
    const done = '{"terminals":[{"address":"t2","state":"finished"}]}';
    const { runner, calls } = fakeRunner((call) => hcAnswer(call, done));

    const result = await startTurn(INPUT, runner);

    expect(result).toMatchObject({ terminal: "t7", folder: FOLDER });
    expect(calls.map((call) => call.command)).toEqual(["hc", "git", "hc"]);
  });

  it("refuses a slice name that is not an issue number, and runs nothing", async () => {
    const { runner, calls } = fakeRunner(() => "");

    const result = await startTurn(
      { ...INPUT, slice: "wayfinder-10045" },
      runner,
    );

    expect(result).toEqual({
      error: expect.stringContaining("Pass the issue number of the slice"),
    });
    expect(calls).toEqual([]);
  });
});

describe("startTurn reports each failure it meets", () => {
  it("keeps hc off when git cannot make the worktree, and says what to check", async () => {
    const { runner, calls } = fakeRunner((call) => {
      if (call.command === "git") {
        throw new Error(`fatal: '${FOLDER}' already exists`);
      }
      return hcAnswer(call);
    });

    const result = await startTurn(INPUT, runner);

    expect(result).toEqual({
      error: expect.stringContaining("Check git worktree list"),
    });
    expect(calls.map((call) => call.command)).toEqual(["hc", "git"]);
  });

  it("keeps the worktree when hc cannot start the turn, and names it", async () => {
    const { runner } = fakeRunner((call) => {
      if (call.args[0] === "run") {
        throw new Error("hc: the daemon is not running");
      }
      return hcAnswer(call);
    });

    const result = await startTurn(INPUT, runner);

    expect(result).toEqual({
      error: expect.stringMatching(
        new RegExp(`daemon is not running.*${FOLDER} and branch`),
      ),
    });
  });
});
