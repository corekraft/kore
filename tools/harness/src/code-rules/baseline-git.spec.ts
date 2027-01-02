import { execFileSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import { gitBaselineReader } from "./baseline-git.js";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));

const list = "apps/lanes/detekt-baseline-main.xml";
const options = { cwd: "/checkout", base: "origin/main", head: "HEAD" };

function answersFrom(answers: Record<string, string | Error>): void {
  vi.mocked(execFileSync).mockImplementation(((
    _file: string,
    args: readonly string[],
  ) => {
    const answer = answers[args.join(" ")];
    if (answer === undefined) {
      throw new Error(`no answer for git ${args.join(" ")}`);
    }
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  }) as unknown as typeof execFileSync);
}

describe("the git reader of the list check", () => {
  it("reads each list as it is at the base and at the head", () => {
    answersFrom({
      [`diff --name-only origin/main...HEAD`]: `${list}\n`,
      [`ls-tree --full-tree --name-only origin/main -- ${list}`]: `${list}\n`,
      [`show origin/main:${list}`]: "a\n",
      [`ls-tree --full-tree --name-only HEAD -- ${list}`]: `${list}\n`,
      [`show HEAD:${list}`]: "a\nb\n",
    });
    const reader = gitBaselineReader(options);

    expect(reader.changedPaths()).toEqual([list]);
    expect(reader.readMain(list)).toBe("a\n");
    expect(reader.readHead(list)).toBe("a\nb\n");
  });

  it("reads no base text for a list that the base does not have", () => {
    answersFrom({
      [`ls-tree --full-tree --name-only origin/main -- ${list}`]: "",
    });
    const reader = gitBaselineReader(options);

    expect(reader.readMain(list)).toBeUndefined();
    expect(vi.mocked(execFileSync)).not.toHaveBeenCalledWith(
      "git",
      ["show", `origin/main:${list}`],
      expect.anything(),
    );
  });

  it("names the failed git command, the checkout and the fetch that fixes it", () => {
    const stderr = Object.assign(new Error("git failed"), {
      stderr: "fatal: ambiguous argument 'origin/main...HEAD'",
    });
    answersFrom({
      [`diff --name-only origin/main...HEAD`]: stderr,
    });
    const reader = gitBaselineReader(options);

    expect(() => reader.changedPaths()).toThrow(
      "git diff --name-only origin/main...HEAD failed in /checkout: fatal: ambiguous argument 'origin/main...HEAD'. Fetch origin/main in that checkout, then rerun the check.",
    );
  });

  it("passes an error that is not an unknown base or head unchanged", () => {
    const notARepository = Object.assign(new Error("git failed"), {
      stderr: "fatal: not a git repository",
    });
    answersFrom({
      [`diff --name-only origin/main...HEAD`]: notARepository,
    });
    const reader = gitBaselineReader(options);

    expect(() => reader.changedPaths()).toThrow(notARepository);
    expect(() => reader.changedPaths()).not.toThrow(/Fetch/);
  });
});
