import { describe, expect, it } from "vitest";
import {
  CommandError,
  type RunOptions,
  type Runner,
} from "../runtime/index.js";
import { startJudge } from "./judge-turn.js";

interface Call {
  command: string;
  args: readonly string[];
  options?: RunOptions | undefined;
}

const HEAD = "2ab5e7df1a1b37073e5dd4e3a34f0ac815acfb9c";
const OLDER = "0123456789abcdef0123456789abcdef01234567";
const REPO = "/repo";
const OWNER = { author: { login: "junners" }, authorAssociation: "OWNER" };

function proof(commit: string): string {
  return `Runtime proof of head ${commit}\n\nThe slice works.`;
}

function fakeRunner(pullRequest: unknown, ghFails = false) {
  const calls: Call[] = [];
  const runner: Runner = {
    async run(command, args, options) {
      calls.push({ command, args: [...args], options });
      if (command === "gh" && ghFails) {
        throw new CommandError(command, args, {
          stdout: "",
          stderr: "HTTP 404: Could not resolve to a pull request",
          code: 1,
        });
      }
      if (command === "gh") {
        return { stdout: JSON.stringify(pullRequest), stderr: "", code: 0 };
      }
      const stdout =
        args[0] === "ls"
          ? '{"terminals":[]}'
          : '{"address":"t9","state":"live"}';
      return { stdout, stderr: "", code: 0 };
    },
  };
  return { runner, calls };
}

async function refusedBy(comment: object) {
  const { runner, calls } = fakeRunner({
    headRefOid: HEAD,
    comments: [comment],
  });
  const result = await startJudge({ pr: "42", repoRoot: REPO }, runner);
  expect(result).toMatchObject({ started: false });
  expect(calls.map((call) => call.command)).toEqual(["gh"]);
}

describe("startJudge starts no judge for a proof of an older commit", () => {
  it("starts no judge for a pull request whose proof names an older commit", async () => {
    const { runner, calls } = fakeRunner({
      headRefOid: HEAD,
      comments: [{ ...OWNER, body: proof(OLDER) }],
    });

    const result = await startJudge({ pr: "42", repoRoot: REPO }, runner);

    expect(result).toEqual({
      started: false,
      reason: expect.stringContaining(`Runtime proof of head ${HEAD}`),
    });
    expect(calls.map((call) => call.command)).toEqual(["gh"]);
  });
});

describe("startJudge starts one judge for a proof of the head", () => {
  it("starts one judge under the key judge-N, with the judge role and the Haiku model", async () => {
    const { runner, calls } = fakeRunner({
      headRefOid: HEAD,
      comments: [{ ...OWNER, body: proof(HEAD) }],
    });

    const result = await startJudge({ pr: "42", repoRoot: REPO }, runner);

    const folder = `${REPO}/.claude/worktrees/wayfinder-judge-42`;
    expect(result).toMatchObject({
      started: true,
      turn: { terminal: "t9", folder, branch: "wayfinder/slice-judge-42" },
    });
    const lines = calls.map((call) => [call.command, ...call.args].join(" "));
    expect(lines).toContain(
      `hc run --json --bg --name wayfinder-judge-42 --cwd ${folder} --label kore-slice=judge-42 --label model=claude-haiku-5-5 -- claude --agent judge --model claude-haiku-5-5 Judge https://github.com/corekraft/kore/pull/42 at head ${HEAD}. Read its runtime proof, then merge it or send it back. Do not merge a draft pull request.`,
    );
  });

  it("starts a judge for a proof posted by the kore writer app", async () => {
    const writer = {
      author: { login: "kore-writer" },
      authorAssociation: "NONE",
      body: proof(HEAD),
    };
    const { runner } = fakeRunner({ headRefOid: HEAD, comments: [writer] });

    const result = await startJudge({ pr: "42", repoRoot: REPO }, runner);

    expect(result).toMatchObject({ started: true });
  });
});

describe("startJudge refuses a proof with no right or no exact form", () => {
  it("refuses a proof from an author with no right", () =>
    refusedBy({
      author: { login: "someone-else" },
      authorAssociation: "NONE",
      body: proof(HEAD),
    }));

  it("refuses a proof that names only a short commit", () =>
    refusedBy({ ...OWNER, body: `Runtime proof of head ${HEAD.slice(0, 7)}` }));

  it("refuses a proof that is not the first line of its comment", () =>
    refusedBy({ ...OWNER, body: `Status: done\n${proof(HEAD)}` }));
});

describe("startJudge reports what it cannot read, and starts nothing", () => {
  it("refuses a pull request number that is not digits, and runs nothing", async () => {
    const { runner, calls } = fakeRunner({ headRefOid: HEAD, comments: [] });

    const result = await startJudge({ pr: "#42", repoRoot: REPO }, runner);

    expect(result).toEqual({
      error: expect.stringContaining('No pull request named "#42"'),
    });
    expect(calls).toEqual([]);
  });

  it("names the pull request and the next step when gh cannot read it", async () => {
    const { runner, calls } = fakeRunner(undefined, true);

    const result = await startJudge({ pr: "42", repoRoot: REPO }, runner);

    expect(result).toEqual({
      error: expect.stringMatching(
        /gh could not read pull request 42.*No judge started/,
      ),
    });
    expect(calls.map((call) => call.command)).toEqual(["gh"]);
  });
});
