import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { fetchFromGitHub } from "./pr-diff.js";
import { verdictHeads, type VerdictHeadsInput } from "./verdict-carry.js";

vi.mock("./pr-diff.js", () => ({ fetchFromGitHub: vi.fn() }));

const sha = (digit: string) => digit.repeat(40);
const MAIN = sha("1");
const BASE = sha("2");
const EARLIER = sha("3");
const MERGED_MAIN = sha("4");
const HEAD = sha("5");
const MERGED_TREE = sha("6");
const HAND_EDITED_TREE = sha("7");
const WRITER = sha("8");
const OTHER = sha("9");
const BAD_EARLIER = sha("a");

const PR_CHANGE = ":100644 100644 1111111 2222222 M\tsrc/a.ts\n";
const CHANGED_ON_MAIN = ":100644 100644 3333333 4444444 M\tsrc/a.ts\n";
const MAIN_ON_GITHUB = "gh api repos/corekraft/kore/commits/main --jq .sha";

const git = (...args: string[]) =>
  ["git", "--no-replace-objects", ...args].join(" ");
const diff = (from: string, to: string) =>
  git("diff", "--raw", "--no-renames", "--full-index", from, to);
const revList = (from: string, to: string) =>
  git("rev-list", "--first-parent", "--parents", `${from}..${to}`);
const ancestor = (older: string, newer: string) =>
  git("merge-base", "--is-ancestor", older, newer);

const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });
const fails: RunResult = { stdout: "", stderr: "fatal", code: 1 };
type Overrides = [string, RunResult][];

function cleanMerge(): Map<string, RunResult> {
  return new Map<string, RunResult>([
    [MAIN_ON_GITHUB, ok(`${MAIN}\n`)],
    [ancestor(EARLIER, HEAD), ok()],
    [git("merge-base", "--all", MAIN, EARLIER), ok(`${BASE}\n`)],
    [git("merge-base", "--all", MAIN, HEAD), ok(`${MERGED_MAIN}\n`)],
    [diff(BASE, EARLIER), ok(PR_CHANGE)],
    [diff(MERGED_MAIN, HEAD), ok(PR_CHANGE)],
    [revList(EARLIER, HEAD), ok(`${HEAD} ${EARLIER} ${MERGED_MAIN}\n`)],
    [ancestor(MERGED_MAIN, MAIN), ok()],
    [
      git("merge-tree", "--write-tree", EARLIER, MERGED_MAIN),
      ok(`${MERGED_TREE}\n`),
    ],
    [git("rev-parse", `${HEAD}^{tree}`), ok(`${MERGED_TREE}\n`)],
  ]);
}

function answersWith(overrides: Overrides): Map<string, RunResult> {
  return new Map([...cleanMerge(), ...overrides]);
}

function fakeRunner(answers: Map<string, RunResult>) {
  return {
    run: vi.fn<Runner["run"]>(async (command, args) => {
      const key = [command, ...args].join(" ");
      const answer = answers.get(key);
      if (answer === undefined) {
        throw new Error(`The spec did not script: ${key}`);
      }
      return answer;
    }),
  };
}

const input: VerdictHeadsInput = {
  root: "/repo",
  repo: "corekraft/kore",
  base: "main",
  head: HEAD,
  earlierHeads: [EARLIER],
  carryOn: true,
};

async function headsWith(overrides: Overrides): Promise<string[]> {
  return await verdictHeads(fakeRunner(answersWith(overrides)), input);
}

describe("verdict heads with the verdict-carry flag off", () => {
  it("gives the current head only, and reads nothing", async () => {
    const runner = fakeRunner(cleanMerge());

    expect(await verdictHeads(runner, { ...input, carryOn: false })).toEqual([
      HEAD,
    ]);
    expect(runner.run).not.toHaveBeenCalled();
  });
});

describe("verdict heads with the verdict-carry flag on", () => {
  it("carries an earlier head across a clean merge of main", async () => {
    expect(await verdictHeads(fakeRunner(cleanMerge()), input)).toEqual([
      HEAD,
      EARLIER,
    ]);
  });

  it("gives the current head only when the pull request is not based on main", async () => {
    const runner = fakeRunner(cleanMerge());

    expect(await verdictHeads(runner, { ...input, base: "release" })).toEqual([
      HEAD,
    ]);
    expect(runner.run).not.toHaveBeenCalled();
  });

  it("gives the current head only when GitHub does not give main's commit", async () => {
    expect(await headsWith([[MAIN_ON_GITHUB, fails]])).toEqual([HEAD]);
  });

  it("carries only the earlier heads that pass, and keeps the current head first", async () => {
    const runner = fakeRunner(
      answersWith([[ancestor(BAD_EARLIER, HEAD), fails]]),
    );

    expect(
      await verdictHeads(runner, {
        ...input,
        earlierHeads: [BAD_EARLIER, EARLIER],
      }),
    ).toEqual([HEAD, EARLIER]);
  });
});

describe("verdict heads with the verdict-carry flag on, refusing a change it cannot prove", () => {
  it("does not carry when main changed a file of the pull request", async () => {
    expect(
      await headsWith([[diff(MERGED_MAIN, HEAD), ok(CHANGED_ON_MAIN)]]),
    ).toEqual([HEAD]);
  });

  it("does not carry a merge whose tree was hand-edited", async () => {
    expect(
      await headsWith([
        [git("rev-parse", `${HEAD}^{tree}`), ok(`${HAND_EDITED_TREE}\n`)],
      ]),
    ).toEqual([HEAD]);
  });

  it("does not carry when a new commit after the merge has one parent", async () => {
    const writerOnTop = `${WRITER} ${HEAD}\n${HEAD} ${EARLIER} ${MERGED_MAIN}\n`;

    expect(
      await headsWith([[revList(EARLIER, HEAD), ok(writerOnTop)]]),
    ).toEqual([HEAD]);
  });

  it("does not carry when the merge brings in a commit that main does not contain", async () => {
    expect(await headsWith([[ancestor(MERGED_MAIN, MAIN), fails]])).toEqual([
      HEAD,
    ]);
  });

  it("does not carry when the merges do not start from the earlier head", async () => {
    const otherStart = `${HEAD} ${OTHER} ${MERGED_MAIN}\n`;

    expect(await headsWith([[revList(EARLIER, HEAD), ok(otherStart)]])).toEqual(
      [HEAD],
    );
  });

  it("does not carry when git names more than one merge base with main", async () => {
    const twoBases = ok(`${BASE}\n${OTHER}\n`);

    expect(
      await headsWith([[git("merge-base", "--all", MAIN, EARLIER), twoBases]]),
    ).toEqual([HEAD]);
  });

  it("does not carry when git cannot print the diff of the pull request", async () => {
    expect(await headsWith([[diff(BASE, EARLIER), fails]])).toEqual([HEAD]);
  });

  it("does not carry a merge that git cannot make again without a conflict", async () => {
    expect(
      await headsWith([
        [git("merge-tree", "--write-tree", EARLIER, MERGED_MAIN), fails],
      ]),
    ).toEqual([HEAD]);
  });
});

describe("verdict heads with the verdict-carry flag on and the pull request fetched first", () => {
  beforeEach(() => {
    vi.mocked(fetchFromGitHub).mockResolvedValue(ok());
  });

  it("fetches main and the head from GitHub before it reads git", async () => {
    const runner = fakeRunner(cleanMerge());

    await verdictHeads(runner, { ...input, fetchFirst: true });

    expect(fetchFromGitHub).toHaveBeenCalledWith(
      runner,
      "/repo",
      "corekraft/kore",
      ["main", HEAD],
    );
    expect(
      vi.mocked(fetchFromGitHub).mock.invocationCallOrder[0] ?? Infinity,
    ).toBeLessThan(runner.run.mock.invocationCallOrder[0] ?? 0);
  });

  it("carries a clean merge of main that only GitHub holds, once the fetch has brought it", async () => {
    let fetched = false;
    vi.mocked(fetchFromGitHub).mockImplementation(async () => {
      fetched = true;
      return ok();
    });
    const answers = cleanMerge();
    const runner = {
      run: vi.fn<Runner["run"]>(async (command, args) => {
        if (command === "git" && !fetched) {
          return fails;
        }
        return answers.get([command, ...args].join(" ")) ?? fails;
      }),
    };

    expect(await verdictHeads(runner, { ...input, fetchFirst: true })).toEqual([
      HEAD,
      EARLIER,
    ]);
  });

  it("reads nothing from GitHub when the fetch is not asked for", async () => {
    await verdictHeads(fakeRunner(cleanMerge()), {
      ...input,
      fetchFirst: false,
    });

    expect(fetchFromGitHub).not.toHaveBeenCalled();
  });
});

describe("verdict heads when GitHub refuses the fetch", () => {
  beforeEach(() => {
    vi.mocked(fetchFromGitHub).mockResolvedValue(ok());
  });

  it("gives the current head only, and reads no git, when GitHub refuses the fetch", async () => {
    vi.mocked(fetchFromGitHub).mockResolvedValue({
      stdout: "",
      stderr: "fatal: repository not found",
      code: 128,
    });
    const runner = fakeRunner(cleanMerge());

    expect(await verdictHeads(runner, { ...input, fetchFirst: true })).toEqual([
      HEAD,
    ]);
    expect(runner.run).not.toHaveBeenCalled();
  });

  it("warns once with the git error and the fix when GitHub refuses the fetch", async () => {
    vi.mocked(fetchFromGitHub).mockResolvedValue({
      stdout: "",
      stderr: "fatal: repository not found\n",
      code: 128,
    });
    const warn = vi.fn();

    await verdictHeads(fakeRunner(cleanMerge()), {
      ...input,
      fetchFirst: true,
      warn,
    });

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      "git could not fetch main and head 5555555 from github.com/corekraft/kore to carry the judge's verdicts: fatal: repository not found. Fix access to github.com/corekraft/kore, then rerun the command, which carries nothing until then.",
    );
  });

  it("warns nothing when the fetch works", async () => {
    const warn = vi.fn();

    await verdictHeads(fakeRunner(cleanMerge()), {
      ...input,
      fetchFirst: true,
      warn,
    });

    expect(warn).not.toHaveBeenCalled();
  });
});
