import { expect, it } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { startJudge } from "./judge-turn.js";

const HEAD = "2ab5e7df1a1b37073e5dd4e3a34f0ac815acfb9c";
const OLDER = "0123456789abcdef0123456789abcdef01234567";
const OWNER = { author: { login: "junners" }, authorAssociation: "OWNER" };
const SPAWN =
  "skills/bin/harness.mjs session spawn --role judge --model claude-haiku-5-5 --pr 42 --name judge-42 --no-idea Wayfinder judge turn: the pull request names its own slice --brief 42";

type Failing = { gh?: string; node?: string };

const proof = (commit: string) => `Runtime proof of head ${commit}\n\nWorks.`;
const view = (comment: object, state = "OPEN") => ({
  state,
  headRefOid: HEAD,
  comments: [comment],
});

function fakeRunner(answer: unknown, failing: Failing = {}) {
  const calls: { command: string; args: string[] }[] = [];
  const runner: Runner = {
    async run(command, args) {
      calls.push({ command, args: [...args] });
      const refusal = command === "gh" ? failing.gh : failing.node;
      if (refusal !== undefined) {
        const fail = { stdout: "", stderr: refusal, code: 1 };
        throw new CommandError(command, args, fail);
      }
      const stdout = command === "gh" ? JSON.stringify(answer) : "started";
      return { stdout, stderr: "", code: 0 };
    },
  };
  return { runner, calls };
}

async function startWith(answer: unknown, failing: Failing = {}) {
  const { runner, calls } = fakeRunner(answer, failing);
  const result = await startJudge({ pr: "42", repoRoot: "/repo" }, runner);
  return { result, calls, commands: calls.map((call) => call.command) };
}

async function refused(answer: unknown) {
  const { result, commands } = await startWith(answer);
  expect(result).toMatchObject({ started: false });
  expect(commands).toEqual(["gh"]);
}

it("starts no judge for a pull request whose proof names an older commit", async () => {
  const { result, commands } = await startWith(
    view({ ...OWNER, body: proof(OLDER) }),
  );

  expect(result).toEqual({
    started: false,
    reason: expect.stringContaining(`Runtime proof of head ${HEAD}`),
  });
  expect(commands).toEqual(["gh"]);
});

it("spawns the judge role on the Haiku model, named judge-N, for the head it proves", async () => {
  const { result, calls } = await startWith(
    view({ ...OWNER, body: proof(HEAD) }),
  );

  expect(result).toEqual({ started: true, name: "judge-42" });
  expect(calls[1]?.args.join(" ")).toBe(SPAWN);
});

it("starts a judge for a proof posted by the kore writer app", async () => {
  const writer = {
    author: { login: "kore-writer" },
    authorAssociation: "NONE",
    body: proof(HEAD),
  };

  const { result } = await startWith(view(writer));

  expect(result).toMatchObject({ started: true });
});

it("refuses a second call for a head the judge already sent back, and spawns once", async () => {
  const proven = { ...OWNER, body: proof(HEAD) };
  const judged = {
    author: { login: "kore-judge" },
    authorAssociation: "NONE",
    body: `sender: judge judge-42 (judge send-back)\nSent back by the judge: the proof names no test.\n\nhead ${HEAD}`,
  };

  const first = await startWith(view(proven));
  const second = await startWith({
    ...view(proven),
    comments: [proven, judged],
  });

  expect(second.result).toMatchObject({ started: false });
  const spawns = [...first.calls, ...second.calls].filter(
    (c) => c.command === "node",
  );
  expect(spawns).toHaveLength(1);
});

it("refuses a proof from an author with no right", () =>
  refused(
    view({
      author: { login: "someone-else" },
      authorAssociation: "NONE",
      body: proof(HEAD),
    }),
  ));

it("refuses a proof that names only a short commit", () =>
  refused(
    view({ ...OWNER, body: `Runtime proof of head ${HEAD.slice(0, 7)}` }),
  ));

it("refuses a proof that is not the first line of its comment", () =>
  refused(view({ ...OWNER, body: `Status: done\n${proof(HEAD)}` })));

it("starts no judge for a merged pull request, even with a proof of its head", async () => {
  const { result, commands } = await startWith(
    view({ ...OWNER, body: proof(HEAD) }, "MERGED"),
  );

  expect(result).toEqual({
    started: false,
    reason: expect.stringContaining("is MERGED, not open"),
  });
  expect(commands).toEqual(["gh"]);
});

it("names the refusal of harness session spawn, such as a judge already live under its name", async () => {
  const { result } = await startWith(view({ ...OWNER, body: proof(HEAD) }), {
    node: "name judge-42 is already in use",
  });

  expect(result).toEqual({
    error: expect.stringMatching(/did not start judge-42.*already in use/),
  });
});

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
    error: expect.stringMatching(
      /gh could not read pull request 42.*No judge started/,
    ),
  });
  expect(commands).toEqual(["gh"]);
});

it("names no command that this branch does not register, in any refusal", async () => {
  const bad = await startJudge(
    { pr: "#42", repoRoot: "/repo" },
    fakeRunner({}).runner,
  );
  const unread = await startWith({}, { gh: "HTTP 404" });
  const spawnFailed = await startWith(view({ ...OWNER, body: proof(HEAD) }), {
    node: "name judge-42 is already in use",
  });

  for (const result of [bad, unread.result, spawnFailed.result]) {
    expect(JSON.stringify(result)).not.toContain("kore relay");
  }
});
