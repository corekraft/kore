import { describe, expect, it } from "vitest";
import {
  branchAndPush,
  patternOf,
  pullsOf,
  refuseBaseOffMain,
  ticketOf,
} from "./pr-from-result-git.js";
import {
  BASE,
  BRANCH,
  fail,
  ISSUE_JSON,
  ok,
  PR_JSON,
  PR_LIST,
  PR_URL,
  PUSH,
  REPO,
  ROOT,
  TICKET,
  TICKET_BODY,
  TICKET_URL,
  TITLE,
  WT,
  runnerWith,
} from "./pr-from-result-support.js";

const COMMIT = "f00ba4";
const SWITCH = `git switch -c ${BRANCH}`;
const ABSENT = `git rev-parse --verify --quiet refs/heads/${BRANCH}`;
const FETCH = "git fetch origin main";
const ANCESTOR = `git merge-base --is-ancestor ${BASE} origin/main`;

describe("the Safety pattern of the ticket body", () => {
  it("returns the Safety pattern line that the ticket body holds", () => {
    expect(patternOf(TICKET_BODY)).toBe("dark-launched");
  });

  it("refuses a ticket with no Safety pattern line, in one sentence that says what to add", () => {
    expect(() => patternOf("Text only.\n")).toThrow(
      "The ticket has no Safety pattern line, so nothing was opened; add the line to the ticket on GitHub, then rerun.",
    );
  });

  it("tells a from-result reader to rerun harness pr from-result for a Safety pattern line that names no pattern", () => {
    expect(() => patternOf("Safety pattern: yolo\n")).toThrow(
      'The Safety pattern of the ticket cannot be read, so nothing was opened; the reader says "the ticket\'s Safety pattern line names "yolo", which is not a safety pattern. Fix that line to one of no-behaviour-change, feature-flagged, dark-launched, branch-by-abstraction, expand-contract, or none, then rerun `harness pr from-result` with the same arguments.".',
    );
  });
});

describe("the base of a result, against origin main", () => {
  it("refuses a failed fetch of origin main, and names its stderr", async () => {
    const { run } = runnerWith({ [FETCH]: fail("no route\n") });

    await expect(refuseBaseOffMain({ run }, ROOT, BASE)).rejects.toThrow(
      'git fetch origin main failed with "no route", so nothing was unpacked; check the network and the origin remote, then rerun.',
    );
  });

  it("refuses a base that is not an ancestor of origin main", async () => {
    const { run } = runnerWith({ [FETCH]: ok(), [ANCESTOR]: fail("") });

    await expect(refuseBaseOffMain({ run }, ROOT, BASE)).rejects.toThrow(
      `The base ${BASE} is not a commit of origin/main, so nothing was unpacked;`,
    );
  });

  it("accepts a base that is an ancestor of origin main", async () => {
    const { run } = runnerWith({ [FETCH]: ok(), [ANCESTOR]: ok() });

    await expect(
      refuseBaseOffMain({ run }, ROOT, BASE),
    ).resolves.toBeUndefined();
  });
});

describe("the pull requests of the ticket branch, in every state", () => {
  it("returns no pull request when gh lists none for the branch", async () => {
    const { run } = runnerWith({ [PR_LIST]: ok("[]") });

    await expect(pullsOf({ run }, ROOT, REPO, BRANCH)).resolves.toEqual([]);
  });

  it("returns a merged pull request too, with its state, so a second run can see it", async () => {
    const merged = JSON.stringify([
      { number: 88, url: PR_URL, state: "MERGED" },
    ]);
    const { run } = runnerWith({ [PR_LIST]: ok(merged) });

    await expect(pullsOf({ run }, ROOT, REPO, BRANCH)).resolves.toEqual([
      { number: 88, url: PR_URL, state: "MERGED" },
    ]);
  });

  it("returns the open pull request that gh lists for the branch", async () => {
    const { run } = runnerWith({ [PR_LIST]: ok(PR_JSON) });

    await expect(pullsOf({ run }, ROOT, REPO, BRANCH)).resolves.toEqual([
      { number: 88, url: PR_URL, state: "OPEN" },
    ]);
  });

  it("refuses gh output that is not JSON, so nothing is opened on a guess", async () => {
    const { run } = runnerWith({ [PR_LIST]: ok("not json") });

    await expect(pullsOf({ run }, ROOT, REPO, BRANCH)).rejects.toThrow(
      "is not JSON, so nothing was opened",
    );
  });

  it("refuses gh output that is JSON but not a list, and reads no pull request from it", async () => {
    const { run } = runnerWith({ [PR_LIST]: ok('{"number":88}') });

    await expect(pullsOf({ run }, ROOT, REPO, BRANCH)).rejects.toThrow(
      `gh pr list for ${BRANCH} in ${REPO} printed JSON that is not a list, so no pull request was read; check gh auth status, then rerun.`,
    );
  });
});

describe("the title and body of the ticket, from one read", () => {
  it("returns the title, url and body of the ticket from one gh call", async () => {
    const { run } = runnerWith({
      [ISSUE_JSON]: ok(
        JSON.stringify({ title: TITLE, url: TICKET_URL, body: TICKET_BODY }),
      ),
    });

    await expect(ticketOf({ run }, ROOT, REPO, TICKET)).resolves.toEqual({
      title: TITLE,
      url: TICKET_URL,
      body: TICKET_BODY,
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("refuses a ticket that prints no title", async () => {
    const { run } = runnerWith({
      [ISSUE_JSON]: ok(JSON.stringify({ url: TICKET_URL, body: "" })),
    });

    await expect(ticketOf({ run }, ROOT, REPO, TICKET)).rejects.toThrow(
      `gh issue view printed no title, url or body for the ticket in ${REPO}, so nothing was opened;`,
    );
  });
});

describe("the branch of a result, pushed with the commit hooks off", () => {
  it("creates the branch at the commit, then pushes it, with the hooks off in both steps", async () => {
    const runner = runnerWith({
      [ABSENT]: fail(""),
      [SWITCH]: ok(),
      [PUSH]: ok(),
    });

    await branchAndPush(runner, ROOT, WT, BRANCH, COMMIT);

    expect(runner.keys).toEqual([
      `git rev-parse --verify --quiet refs/heads/${BRANCH}`,
      SWITCH,
      PUSH,
    ]);
    expect(runner.envs.get(SWITCH)?.["GIT_CONFIG_VALUE_0"]).toBe("/dev/null");
    expect(runner.envs.get(PUSH)?.["GIT_CONFIG_VALUE_0"]).toBe("/dev/null");
  });

  it("refuses a branch that already exists on another commit, and pushes nothing", async () => {
    const runner = runnerWith({ [ABSENT]: ok("0123abc\n") });

    await expect(
      branchAndPush(runner, ROOT, WT, BRANCH, COMMIT),
    ).rejects.toThrow(
      `The branch ${BRANCH} already exists on another commit, so nothing was pushed;`,
    );
    expect(runner.keys.some((key) => key.startsWith("git push"))).toBe(false);
  });

  it("refuses a failed push, and says no pull request was opened", async () => {
    const runner = runnerWith({
      [ABSENT]: fail(""),
      [SWITCH]: ok(),
      [PUSH]: fail("rejected\n"),
    });

    await expect(
      branchAndPush(runner, ROOT, WT, BRANCH, COMMIT),
    ).rejects.toThrow(
      `git push of ${BRANCH} failed with "rejected", so no pull request was opened;`,
    );
  });
});
