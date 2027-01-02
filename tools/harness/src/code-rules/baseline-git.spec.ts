import { execFileSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import { gitBaselineReader } from "./baseline-git.js";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));

const list = "apps/lanes/detekt-baseline-main.xml";
const renamed = "apps/lanes/detekt-baseline-renamed.xml";
const options = { cwd: "/checkout", base: "origin/main", head: "HEAD" };
const diffCommand = "diff --name-status -M origin/main...HEAD";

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
      [diffCommand]: `M\t${list}\n`,
      [`ls-tree --full-tree --name-only origin/main -- ${list}`]: `${list}\n`,
      [`show origin/main:${list}`]: "a\n",
      [`ls-tree --full-tree --name-only HEAD -- ${list}`]: `${list}\n`,
      [`show HEAD:${list}`]: "a\nb\n",
    });
    const reader = gitBaselineReader(options);

    expect(reader.changedFiles()).toEqual([{ headPath: list, mainPath: list }]);
    expect(reader.readMain(list)).toBe("a\n");
    expect(reader.readHead(list)).toBe("a\nb\n");
  });

  it("reads a rename as the old path on main and the new path on head", () => {
    answersFrom({
      [diffCommand]: `R087\t${list}\t${renamed}\n`,
    });
    const reader = gitBaselineReader(options);

    expect(reader.changedFiles()).toEqual([
      { headPath: renamed, mainPath: list },
    ]);
  });

  it("reads a deleted list as present on main only", () => {
    answersFrom({
      [diffCommand]: `D\t${list}\n`,
    });
    const reader = gitBaselineReader(options);

    expect(reader.changedFiles()).toEqual([
      { headPath: undefined, mainPath: list },
    ]);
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

  it("names the failed git command, the checkout and both refs to resolve", () => {
    const stderr = Object.assign(new Error("git failed"), {
      stderr: "fatal: ambiguous argument 'origin/main...HEAD'",
    });
    answersFrom({
      [diffCommand]: stderr,
    });
    const reader = gitBaselineReader(options);

    expect(() => reader.changedFiles()).toThrow(
      "git diff --name-status -M origin/main...HEAD failed in /checkout: fatal: ambiguous argument 'origin/main...HEAD'. Make sure git can resolve origin/main and HEAD in that checkout, fetch the one it lacks, then rerun the check.",
    );
  });

  it("names both refs when git cannot resolve the head", () => {
    const stderr = Object.assign(new Error("git failed"), {
      stderr: "fatal: bad revision 'HEAD'",
    });
    answersFrom({
      [`ls-tree --full-tree --name-only HEAD -- ${list}`]: stderr,
    });
    const reader = gitBaselineReader(options);

    expect(() => reader.readHead(list)).toThrow(
      /resolve origin\/main and HEAD in that checkout/,
    );
  });
});

describe("the git reader refuses what it cannot read", () => {
  it("passes an error that is not an unknown base or head unchanged", () => {
    const notARepository = Object.assign(new Error("git failed"), {
      stderr: "fatal: not a git repository",
    });
    answersFrom({
      [diffCommand]: notARepository,
    });
    const reader = gitBaselineReader(options);

    expect(() => reader.changedFiles()).toThrow(notARepository);
    expect(() => reader.changedFiles()).not.toThrow(/Fetch|resolve/);
  });
});
