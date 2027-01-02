import { expect, it, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { finishSlice } from "./done.js";
import { readHandoff } from "./handoff.js";

vi.mock("./handoff.js");

const SLICE = 10135;
const HEAD = "2ab5e7df1a1b37073e5dd4e3a34f0ac815acfb9c";
const OLDER = "0123456789abcdef0123456789abcdef01234567";
const HANDOFF = "The finish works. The next slice starts on its own.";
const WRITER = { author: { login: "kore-writer" }, authorAssociation: "NONE" };
const PROOF_URL = "https://github.com/corekraft/kore/pull/10310#issuecomment-1";
const ISSUE_LINK = `https://github.com/corekraft/kore/issues/${SLICE}`;
const proof = (commit: string) => ({
  ...WRITER,
  url: PROOF_URL,
  body: `Runtime proof of head ${commit}\n\nWorks.`,
});
const pull = (comments = [proof(HEAD)]) => ({
  number: 10310,
  title: "Part of the relay",
  url: "https://github.com/corekraft/kore/pull/10310",
  headRefOid: HEAD,
  body: `Summary.\n\nRefs #${SLICE}\n`,
  comments,
});
const FINISHED_AT = "2027-01-02T10:00:00Z";
const finishComment = (commit = HEAD) => ({
  ...WRITER,
  createdAt: FINISHED_AT,
  body: `Finished by its agent with kore relay done. Checked.\n\nMerged pull request "Part of the relay": https://github.com/corekraft/kore/pull/10310\nRuntime proof: ${PROOF_URL}\nHead commit: ${commit}\n\nHandoff:\n${HANDOFF}`,
});

interface Issue {
  state?: string;
  stateReason?: string | null;
  comments?: object[];
  reopens?: string[];
}

function answer(args: readonly string[], pulls: object[], issue: Issue) {
  if (args[0] === "pr") {
    return JSON.stringify(pulls);
  }
  if (args[0] === "api") {
    return (issue.reopens ?? []).join("\n");
  }
  if (args[1] === "view") {
    return JSON.stringify({
      title: "Wayfinder Relay: finish a slice",
      state: "OPEN",
      stateReason: null,
      comments: [],
      ...issue,
    });
  }
  return "";
}

function runnerWith(pulls: object[], issue: Issue = {}) {
  const calls: string[][] = [];
  const runner: Runner = {
    async run(_command, args) {
      calls.push([...args]);
      return { stdout: answer(args, pulls, issue), stderr: "", code: 0 };
    },
  };
  return { runner, calls };
}

function failingOn(kind: string, runner: Runner): Runner {
  return {
    async run(command, args, options) {
      if (args[1] !== kind) {
        return runner.run(command, args, options);
      }
      const result = { stdout: "", stderr: "HTTP 502", code: 1 };
      throw new CommandError(command, args, result);
    },
  };
}

const writes = (calls: string[][]) =>
  calls.filter((args) => args[0] === "issue" && args[1] !== "view");
const finish = (runner: Runner) =>
  finishSlice({ slice: SLICE, repoRoot: "/repo" }, runner);

it("refuses a finish with no handoff, names the handoff, and leaves the issue open", async () => {
  vi.mocked(readHandoff).mockResolvedValue(undefined);
  const { runner, calls } = runnerWith([pull()]);

  expect(await finish(runner)).toEqual({
    finished: false,
    missing: ["handoff"],
    reason: expect.stringContaining("handoff"),
  });
  expect(writes(calls)).toEqual([]);
});

it("refuses a finish while no merged pull request names the slice, and names the merge", async () => {
  vi.mocked(readHandoff).mockResolvedValue(HANDOFF);
  const { runner, calls } = runnerWith([]);

  expect(await finish(runner)).toEqual({
    finished: false,
    missing: ["merge", "proof"],
    reason: expect.stringContaining("merge"),
  });
  expect(writes(calls)).toEqual([]);
});

it("refuses a finish whose proof names an older commit than the merged head", async () => {
  vi.mocked(readHandoff).mockResolvedValue(HANDOFF);
  const { runner, calls } = runnerWith([pull([proof(OLDER)])]);

  expect(await finish(runner)).toEqual({
    finished: false,
    missing: ["proof"],
    reason: expect.stringContaining(`Runtime proof of head ${HEAD}`),
  });
  expect(writes(calls)).toEqual([]);
});

it("finishes a slice with all three parts: one comment with the links and the handoff, then closes the issue as completed", async () => {
  vi.mocked(readHandoff).mockResolvedValue(HANDOFF);
  const { runner, calls } = runnerWith([pull()]);

  expect(await finish(runner)).toEqual({
    finished: true,
    pr: 10310,
    head: HEAD,
  });
  expect(writes(calls).map((args) => args[1])).toEqual(["comment", "close"]);
  const comment = calls.find((args) => args[1] === "comment") ?? [];
  const body = comment[comment.indexOf("--body") + 1] ?? "";
  expect(body).toContain("https://github.com/corekraft/kore/pull/10310");
  expect(body).toContain(PROOF_URL);
  expect(body).toContain(HEAD);
  expect(body).toContain(HANDOFF);
  expect(calls).toContainEqual([
    "issue",
    "close",
    String(SLICE),
    "--reason",
    "completed",
    "--repo",
    "corekraft/kore",
  ]);
});

it("refuses a finish of an issue that is not open, and posts nothing", async () => {
  vi.mocked(readHandoff).mockResolvedValue(HANDOFF);
  const { runner, calls } = runnerWith([pull()], { state: "CLOSED" });

  await expect(finish(runner)).rejects.toThrow("not open");
  expect(writes(calls)).toEqual([]);
});

it("accepts a proof that opens with its sender line, and its proof line after it", async () => {
  vi.mocked(readHandoff).mockResolvedValue(HANDOFF);
  const signed = {
    ...WRITER,
    url: PROOF_URL,
    body: `sender: writer relay-done\nRuntime proof of head ${HEAD}\n\nWorks.`,
  };
  const { runner } = runnerWith([pull([signed])]);

  expect(await finish(runner)).toMatchObject({ finished: true, head: HEAD });
});

it("refuses a proof from an author with no right, and posts nothing", async () => {
  vi.mocked(readHandoff).mockResolvedValue(HANDOFF);
  const stranger = {
    author: { login: "someone" },
    authorAssociation: "NONE",
    url: PROOF_URL,
    body: `Runtime proof of head ${HEAD}\n\nWorks.`,
  };
  const { runner, calls } = runnerWith([pull([stranger])]);

  expect(await finish(runner)).toEqual({
    finished: false,
    missing: ["proof"],
    reason: expect.stringContaining("no runtime proof"),
  });
  expect(writes(calls)).toEqual([]);
});

it("posts no second finish comment when one already exists, and closes the issue", async () => {
  vi.mocked(readHandoff).mockResolvedValue(HANDOFF);
  const { runner, calls } = runnerWith([pull()], {
    comments: [finishComment()],
  });

  expect(await finish(runner)).toMatchObject({ finished: true, head: HEAD });
  expect(writes(calls).map((args) => args[1])).toEqual(["close"]);
});

it("returns the result of a slice already finished and closed as completed, and writes nothing", async () => {
  const { runner, calls } = runnerWith([pull()], {
    state: "CLOSED",
    stateReason: "COMPLETED",
    comments: [finishComment()],
  });

  expect(await finish(runner)).toMatchObject({ finished: true, head: HEAD });
  expect(writes(calls)).toEqual([]);
});

it("refuses a late finish of an issue reopened after its finish, and posts nothing", async () => {
  const { runner, calls } = runnerWith([pull()], {
    stateReason: "REOPENED",
    reopens: ["2027-01-02T11:00:00Z"],
    comments: [finishComment()],
  });

  await expect(finish(runner)).rejects.toThrow("reopened after its finish");
  expect(writes(calls)).toEqual([]);
});

it("finishes a retry after a failed close, on a slice reopened before its finish", async () => {
  vi.mocked(readHandoff).mockResolvedValue(HANDOFF);
  const { runner, calls } = runnerWith([pull()], {
    stateReason: "REOPENED",
    reopens: ["2027-01-02T09:00:00Z"],
    comments: [finishComment()],
  });

  expect(await finish(runner)).toMatchObject({ finished: true, head: HEAD });
  expect(writes(calls).map((args) => args[1])).toEqual(["close"]);
});

it("names the issue by its link when gh cannot read it", async () => {
  const { runner } = runnerWith([pull()]);

  await expect(finish(failingOn("view", runner))).rejects.toThrow(ISSUE_LINK);
});

it("names the issue by its title and link when a write fails", async () => {
  vi.mocked(readHandoff).mockResolvedValue(HANDOFF);
  const { runner } = runnerWith([pull()]);

  await expect(finish(failingOn("comment", runner))).rejects.toThrow(
    `"Wayfinder Relay: finish a slice" (${ISSUE_LINK})`,
  );
});

it("refuses a slice number that is not a whole issue number, before any call to GitHub", async () => {
  const { runner, calls } = runnerWith([]);

  await expect(
    finishSlice({ slice: 0, repoRoot: "/repo" }, runner),
  ).rejects.toThrow("whole number");
  expect(calls).toEqual([]);
});
