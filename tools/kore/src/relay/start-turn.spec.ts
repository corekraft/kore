import { describe, expect, it } from "vitest";
import {
  CommandError,
  type RunOptions,
  type Runner,
} from "../runtime/index.js";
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

function commandFailed(call: Call, stderr: string): CommandError {
  const result = { stdout: "", stderr, code: 128 };
  return new CommandError(call.command, call.args, result);
}

function repoAnswer(worktrees: Map<string, string>): (call: Call) => string {
  return (call) => {
    if (call.command !== "git") {
      return hcAnswer(call);
    }
    if (call.args[1] === "list") {
      return [...worktrees]
        .map(([folder, branch]) => `worktree ${folder}\nHEAD 0\nbranch refs/heads/${branch}\n`)
        .join("\n");
    }
    const branch = String(call.args[3]);
    const folder = String(call.args[4]);
    if (worktrees.has(folder) || [...worktrees.values()].includes(branch)) {
      throw commandFailed(call, `fatal: a branch named '${branch}' already exists`);
    }
    worktrees.set(folder, branch);
    return "";
  };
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

    expect(result).toMatchObject({ terminal: "t7", folder: FOLDER });
    const lines = calls.map((call) => [call.command, ...call.args].join(" "));
    expect(lines).toEqual([
      "hc ls --json --label kore-slice=10045",
      "git worktree list --porcelain",
      `git worktree add -b ${BRANCH} ${FOLDER} origin/main`,
      `hc run --json --bg --name wayfinder-10045 --cwd ${FOLDER} --label kore-slice=10045 --label model=${MODEL} -- claude --model ${MODEL} ${PACKET}`,
    ]);
    expect(calls[2]?.options).toEqual({ cwd: "/repo" });
  });
});

describe("startTurn reuses the worktree of a slice", () => {
  it("reuses the worktree and branch a finished turn left, and makes no new worktree", async () => {
    const worktrees = new Map([[FOLDER, BRANCH]]);
    const { runner, calls } = fakeRunner(repoAnswer(worktrees));

    const result = await startTurn(INPUT, runner);

    expect(result).toMatchObject({ terminal: "t7", folder: FOLDER, branch: BRANCH });
    expect(calls.map((call) => [call.command, ...call.args].join(" "))).toEqual([
      "hc ls --json --label kore-slice=10045",
      "git worktree list --porcelain",
      expect.stringMatching(/^hc run --json --bg /),
    ]);
  });

  it("refuses a folder that holds another branch, and runs no hc run", async () => {
    const worktrees = new Map([[FOLDER, "other/branch"]]);
    const { runner, calls } = fakeRunner(repoAnswer(worktrees));

    const result = await startTurn(INPUT, runner);

    expect(result).toEqual({
      error: expect.stringContaining(`${FOLDER} holds branch other/branch, not ${BRANCH}`),
    });
    expect(calls.map((call) => call.command)).toEqual(["hc", "git"]);
  });

  it("restarts after an hc run that failed: the second start reuses the worktree", async () => {
    const worktrees = new Map<string, string>();
    const answer = repoAnswer(worktrees);
    let runFails = true;
    const { runner, calls } = fakeRunner((call) => {
      if (call.args[0] === "run" && runFails) {
        runFails = false;
        throw commandFailed(call, "hc: the daemon is not running");
      }
      return answer(call);
    });

    const failed = await startTurn(INPUT, runner);
    const restarted = await startTurn(INPUT, runner);

    expect(failed).toEqual({ error: expect.stringContaining("daemon is not running") });
    expect(restarted).toMatchObject({ terminal: "t7", folder: FOLDER, branch: BRANCH });
    expect(calls.filter((call) => call.args[1] === "add")).toHaveLength(1);
  });
});

// A kept branch: git holds the branch, no worktree is on it, and git refuses -b.
function keptBranchAnswer(call: Call): string {
  if (call.command !== "git") {
    return hcAnswer(call);
  }
  if (call.args[0] === "branch") {
    return `  ${BRANCH}\n`;
  }
  if (call.args[1] === "list") {
    return "";
  }
  throw commandFailed(call, `fatal: a branch named '${BRANCH}' already exists`);
}

describe("startTurn refuses a kept branch that has no folder", () => {
  it("names the state and both commands that clear it, and runs no hc run", async () => {
    const { runner, calls } = fakeRunner(keptBranchAnswer);

    const result = await startTurn(INPUT, runner);

    expect(result).toEqual({
      error: expect.stringMatching(
        new RegExp(
          `Branch ${BRANCH} is kept with no folder.*git worktree add ${FOLDER} ${BRANCH}.*git branch -d ${BRANCH}`,
        ),
      ),
    });
    expect(calls.map((call) => [call.command, ...call.args].join(" "))).toEqual([
      "hc ls --json --label kore-slice=10045",
      "git worktree list --porcelain",
      `git worktree add -b ${BRANCH} ${FOLDER} origin/main`,
      `git branch --list ${BRANCH}`,
    ]);
  });

  it("names both failures when git branch --list also fails, and does not hide either", async () => {
    const { runner } = fakeRunner((call) => {
      if (call.command !== "git") {
        return hcAnswer(call);
      }
      if (call.args[0] === "branch") {
        throw commandFailed(call, "fatal: index is locked");
      }
      if (call.args[1] === "list") {
        return "";
      }
      throw commandFailed(call, `fatal: a branch named '${BRANCH}' already exists`);
    });

    const result = await startTurn(INPUT, runner);

    expect(result).toEqual({
      error: expect.stringMatching(/already exists.*index is locked/),
    });
  });

  it("keeps git's reason when another worktree holds the branch, and does not call it kept", async () => {
    const { runner } = fakeRunner((call) => {
      if (call.command !== "git") {
        return hcAnswer(call);
      }
      if (call.args[0] === "branch") {
        return `+ ${BRANCH}\n`;
      }
      if (call.args[1] === "list") {
        return `worktree /repo/.claude/worktrees/other\nHEAD 0\nbranch refs/heads/${BRANCH}\n`;
      }
      throw commandFailed(call, `fatal: a branch named '${BRANCH}' already exists`);
    });

    const result = await startTurn(INPUT, runner);

    expect(result).toEqual({
      error: expect.stringContaining(`fatal: a branch named '${BRANCH}' already exists`),
    });
    expect(result).not.toEqual({
      error: expect.stringContaining("is kept with no folder"),
    });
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

  it("refuses a slice name that is not an issue number, and runs nothing", async () => {
    const { runner, calls } = fakeRunner(() => "");

    const bad = { ...INPUT, slice: "wayfinder-10045" };
    const result = await startTurn(bad, runner);

    expect(result).toEqual({
      error: expect.stringContaining("Pass the issue number of the slice"),
    });
    expect(calls).toEqual([]);
  });
});

describe("startTurn reports each failure it meets", () => {
  it("keeps hc off when git refuses a branch that already exists, and says what to check", async () => {
    const { runner, calls } = fakeRunner((call) => {
      if (call.args.includes("-b")) {
        throw commandFailed(call, "fatal: branch already exists");
      }
      return hcAnswer(call);
    });

    const result = await startTurn(INPUT, runner);

    expect(result).toEqual({
      error: expect.stringContaining("Check git worktree list"),
    });
    expect(calls.map((call) => call.command)).toEqual(["hc", "git", "git", "git"]);
  });

  it("keeps the worktree when hc cannot start the turn, and names it", async () => {
    const { runner } = fakeRunner((call) => {
      if (call.args[0] === "run") {
        throw commandFailed(call, "hc: the daemon is not running");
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

  it("passes on a runner error that is not a command failure", async () => {
    const { runner } = fakeRunner((call) => {
      if (call.command === "hc") {
        throw new Error("spawn hc ENOENT");
      }
      return hcAnswer(call);
    });

    await expect(startTurn(INPUT, runner)).rejects.toThrow("spawn hc ENOENT");
  });
});
