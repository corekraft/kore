import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import { mainMergeCheck } from "./verdict-carry.js";

const sha = (digit: string) => digit.repeat(40);
const MAIN = sha("1");
const BASE = sha("2");
const EARLIER = sha("3");
const MERGED_MAIN = sha("4");
const HEAD = sha("5");
const MERGED_TREE = sha("6");
const EARLIER_SHORT = "3333333";
const HEAD_SHORT = "5555555";
const PR_CHANGE = ":100644 100644 1111111 2222222 M\tsrc/a.ts\n";
const HAND_EDITED = ":100644 100644 7777777 8888888 M\tsrc/a.ts\n";
const REPO = "corekraft/kore";
const ROOT = "/repo";

const git = (...args: string[]) =>
  ["git", "--no-replace-objects", ...args].join(" ");
const diff = (from: string, to: string) =>
  git("diff", "--raw", "--no-renames", "--full-index", from, to);
const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });
const fails: RunResult = { stdout: "", stderr: "fatal", code: 1 };

function cleanMerge(): Map<string, RunResult> {
  return new Map<string, RunResult>([
    [`gh api repos/${REPO}/commits/main --jq .sha`, ok(`${MAIN}\n`)],
    [
      git("rev-parse", "--verify", "--end-of-options", `${MAIN}^{commit}`),
      ok(`${MAIN}\n`),
    ],
    [
      git(
        "rev-parse",
        "--verify",
        "--end-of-options",
        `${EARLIER_SHORT}^{commit}`,
      ),
      ok(`${EARLIER}\n`),
    ],
    [
      git(
        "rev-parse",
        "--verify",
        "--end-of-options",
        `${HEAD_SHORT}^{commit}`,
      ),
      ok(`${HEAD}\n`),
    ],
    [git("merge-base", "--is-ancestor", EARLIER, HEAD), ok()],
    [git("merge-base", "--all", MAIN, EARLIER), ok(`${BASE}\n`)],
    [git("merge-base", "--all", MAIN, HEAD), ok(`${MERGED_MAIN}\n`)],
    [diff(BASE, EARLIER), ok(PR_CHANGE)],
    [diff(MERGED_MAIN, HEAD), ok(PR_CHANGE)],
    [
      git("rev-list", "--first-parent", "--parents", `${EARLIER}..${HEAD}`),
      ok(`${HEAD} ${EARLIER} ${MERGED_MAIN}\n`),
    ],
    [git("merge-base", "--is-ancestor", MERGED_MAIN, MAIN), ok()],
    [
      git("merge-tree", "--write-tree", EARLIER, MERGED_MAIN),
      ok(`${MERGED_TREE}\n`),
    ],
    [git("rev-parse", `${HEAD}^{tree}`), ok(`${MERGED_TREE}\n`)],
  ]);
}

function fakeRunner(answers: Map<string, RunResult>) {
  return {
    run: vi.fn<Runner["run"]>(async (command, args) => {
      const key = [command, ...args].join(" ");
      return answers.get(key) ?? fails;
    }),
  };
}

describe("mainMergeCheck answers whether a pair of heads is a clean merge of main alone", () => {
  it("carries a pair that is a clean merge of main alone, read from short heads", async () => {
    const check = await mainMergeCheck(fakeRunner(cleanMerge()), ROOT, REPO);
    expect(await check(EARLIER_SHORT, HEAD_SHORT)).toBe(true);
  });

  it("names the gh login check, and refuses to answer, when GitHub gives no commit for main", async () => {
    const answers = cleanMerge();
    answers.set(`gh api repos/${REPO}/commits/main --jq .sha`, fails);

    const answer = mainMergeCheck(fakeRunner(answers), ROOT, REPO);

    await expect(answer).rejects.toThrow(JudgeError);
    await expect(answer).rejects.toThrow(/gh auth status/);
  });

  it("names the git fetch, and refuses to answer, when this checkout does not hold main's commit", async () => {
    const answers = cleanMerge();
    answers.delete(
      git("rev-parse", "--verify", "--end-of-options", `${MAIN}^{commit}`),
    );

    const answer = mainMergeCheck(fakeRunner(answers), ROOT, REPO);

    await expect(answer).rejects.toThrow(JudgeError);
    await expect(answer).rejects.toThrow(/git fetch origin main/);
  });

  it("refuses a pair whose head this checkout does not hold", async () => {
    const answers = cleanMerge();
    answers.delete(
      git(
        "rev-parse",
        "--verify",
        "--end-of-options",
        `${HEAD_SHORT}^{commit}`,
      ),
    );
    const check = await mainMergeCheck(fakeRunner(answers), ROOT, REPO);
    expect(await check(EARLIER_SHORT, HEAD_SHORT)).toBe(false);
  });

  it("refuses a pair whose change was edited by hand between the heads", async () => {
    const answers = cleanMerge();
    answers.set(diff(MERGED_MAIN, HEAD), ok(HAND_EDITED));
    const check = await mainMergeCheck(fakeRunner(answers), ROOT, REPO);
    expect(await check(EARLIER_SHORT, HEAD_SHORT)).toBe(false);
  });
});
