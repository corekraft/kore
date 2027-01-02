import { expect, it } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import {
  readIssue,
  readMergedPull,
  readReopenTimes,
  type Target,
} from "./done-github.js";

const SLICE = 10135;
const LINK = `https://github.com/corekraft/kore/issues/${SLICE}`;
const OPEN = { title: "Relay", state: "OPEN", stateReason: null, comments: [] };
const pull = (number: number, body: string) => ({
  number,
  title: "Relay",
  url: "u",
  headRefOid: "h",
  body,
  comments: [],
});

function fake(stdout: string, calls: string[][] = []): Runner {
  return {
    async run(_command, args) {
      calls.push([...args]);
      return { stdout, stderr: "", code: 0 };
    },
  };
}

const targetOf = (runner: Runner): Target => ({
  runner,
  repoRoot: "/repo",
  slice: SLICE,
  subject: LINK,
});

it("reads the title, state, reason and comments of the issue, with the repository flag", async () => {
  const calls: string[][] = [];
  const got = await readIssue(targetOf(fake(JSON.stringify(OPEN), calls)));

  expect(got).toEqual(OPEN);
  expect(calls[0]).toContain("--repo");
});

it("refuses an issue answer with no comments, and names the issue by its link", async () => {
  const partial = { title: "Relay", state: "OPEN", stateReason: null };
  const got = readIssue(targetOf(fake(JSON.stringify(partial))));

  await expect(got).rejects.toThrow(LINK);
});

it("reads the reopen times of the events, without a repository flag", async () => {
  const calls: string[][] = [];
  const times = ["2027-01-02T09:00:00Z", "2027-01-02T11:00:00Z"];
  const got = await readReopenTimes(targetOf(fake(times.join("\n"), calls)));

  expect(got).toEqual(times.map((time) => Date.parse(time)));
  expect(calls[0]).toContain("--paginate");
  expect(calls[0]).not.toContain("--repo");
});

it("reads no reopen times when the issue was never reopened", async () => {
  expect(await readReopenTimes(targetOf(fake("")))).toEqual([]);
});

it("finds the merged pull that names the slice, and skips one that names another", async () => {
  const pulls = [pull(1, "Refs #99"), pull(2, `Refs #${SLICE}`)];

  const got = await readMergedPull(targetOf(fake(JSON.stringify(pulls))));

  expect(got).toMatchObject({ number: 2 });
});

it("refuses a merged-pull answer that is not a list, and names the issue by its link", async () => {
  await expect(readMergedPull(targetOf(fake("{}")))).rejects.toThrow(LINK);
});

it("names the issue by its link when gh fails on a read", async () => {
  const failing: Runner = {
    async run(command, args) {
      const result = { stdout: "", stderr: "HTTP 502", code: 1 };
      throw new CommandError(command, args, result);
    },
  };

  await expect(readIssue(targetOf(failing))).rejects.toThrow(LINK);
});
