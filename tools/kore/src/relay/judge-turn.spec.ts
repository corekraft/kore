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
const OWNER = { author: { login: "junners" }, authorAssociation: "OWNER" };
const BRIEF = `Judge https://github.com/corekraft/kore/pull/42 at head ${HEAD}. Read its runtime proof, then merge it or send it back. Do not merge a draft pull request.`;
const SPAWN = `skills/bin/harness.mjs session spawn --role judge --model claude-haiku-5-5 --pr 42 --name judge-42 --no-idea Wayfinder judge turn: the pull request names its own slice --brief ${BRIEF}`;

const proof = (commit: string) => `Runtime proof of head ${commit}\n\nThe slice works.`;
const pullRequest = (comment: object, state = "OPEN") => ({
  state,
  headRefOid: HEAD,
  comments: [comment],
});

function fakeRunner(view: unknown, failing: { gh?: string; node?: string } = {}) {
  const calls: Call[] = [];
  const runner: Runner = {
    async run(command, args, options) {
      calls.push({ command, args: [...args], options });
      const refusal = command === "gh" ? failing.gh : failing.node;
      if (refusal !== undefined) {
        throw new CommandError(command, args, { stdout: "", stderr: refusal, code: 1 });
      }
      const stdout = command === "gh" ? JSON.stringify(view) : "started";
      return { stdout, stderr: "", code: 0 };
    },
  };
  return { runner, calls };
}

async function startWith(view: unknown, failing: { gh?: string; node?: string } = {}) {
  const { runner, calls } = fakeRunner(view, failing);
  const result = await startJudge({ pr: "42", repoRoot: "/repo" }, runner);
  return { result, calls, commands: calls.map((call) => call.command) };
}

async function refused(view: unknown) {
  const { result, commands } = await startWith(view);
  expect(result).toMatchObject({ started: false });
  expect(commands).toEqual(["gh"]);
}

describe("startJudge starts no judge for a proof of an older commit", () => {
  it("starts no judge for a pull request whose proof names an older commit", async () => {
    const { result, commands } = await startWith(pullRequest({ ...OWNER, body: proof(OLDER) }));

    expect(result).toEqual({
      started: false,
      reason: expect.stringContaining(`Runtime proof of head ${HEAD}`),
    });
    expect(commands).toEqual(["gh"]);
  });
});

describe("startJudge starts one judge through harness session spawn", () => {
  it("spawns the judge role on the Haiku model, named judge-N, for the head it proves", async () => {
    const { result, calls } = await startWith(pullRequest({ ...OWNER, body: proof(HEAD) }));

    expect(result).toEqual({ started: true, name: "judge-42" });
    expect(calls[1]?.command).toBe("node");
    expect(calls[1]?.args.join(" ")).toBe(SPAWN);
    expect(calls[1]?.options).toEqual({ cwd: "/repo" });
  });

  it("starts a judge for a proof posted by the kore writer app", async () => {
    const writer = { author: { login: "kore-writer" }, authorAssociation: "NONE", body: proof(HEAD) };

    const { result } = await startWith(pullRequest(writer));

    expect(result).toMatchObject({ started: true });
  });
});

describe("startJudge refuses a proof with no right or no exact form", () => {
  it("refuses a proof from an author with no right", () =>
    refused(pullRequest({ author: { login: "someone-else" }, authorAssociation: "NONE", body: proof(HEAD) })));

  it("refuses a proof that names only a short commit", () =>
    refused(pullRequest({ ...OWNER, body: `Runtime proof of head ${HEAD.slice(0, 7)}` })));

  it("refuses a proof that is not the first line of its comment", () =>
    refused(pullRequest({ ...OWNER, body: `Status: done\n${proof(HEAD)}` })));
});

describe("startJudge refuses a pull request that cannot take a judge", () => {
  it("starts no judge for a merged pull request, even with a proof of its head", async () => {
    const { result, commands } = await startWith(pullRequest({ ...OWNER, body: proof(HEAD) }, "MERGED"));

    expect(result).toEqual({
      started: false,
      reason: expect.stringContaining("is MERGED, not open"),
    });
    expect(commands).toEqual(["gh"]);
  });

  it("names the refusal of harness session spawn, such as a judge already live under its name", async () => {
    const { result } = await startWith(
      pullRequest({ ...OWNER, body: proof(HEAD) }),
      { node: "name judge-42 is already in use" },
    );

    expect(result).toEqual({
      error: expect.stringMatching(/did not start judge-42.*already in use/),
    });
  });
});

describe("startJudge reports what it cannot read, and starts nothing", () => {
  it("refuses a pull request number that is not digits, and runs nothing", async () => {
    const { runner, calls } = fakeRunner({});

    const result = await startJudge({ pr: "#42", repoRoot: "/repo" }, runner);

    expect(result).toEqual({
      error: expect.stringContaining('No pull request named "#42"'),
    });
    expect(calls).toEqual([]);
  });

  it("names the pull request and the next step when gh cannot read it", async () => {
    const { result, commands } = await startWith({}, { gh: "HTTP 404" });

    expect(result).toEqual({
      error: expect.stringMatching(/gh could not read pull request 42.*No judge started/),
    });
    expect(commands).toEqual(["gh"]);
  });
});
