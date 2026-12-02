import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { localApi } from "./local-api.js";

const ROOT = "/repo";
const REPO = "corekraft/kore";
const RAW = ["api", "-H", "Accept: application/vnd.github.raw"];
const SHA = "head2222";
const BASE = "base1111";

const ok = (stdout: string): RunResult => ({ code: 0, stdout, stderr: "" });

function setup(answers: Record<string, RunResult> = {}) {
  const run = vi.fn<Runner["run"]>((command, args) =>
    Promise.resolve(
      answers[`${command} ${args.join(" ")}`] ?? {
        code: 1,
        stdout: "",
        stderr: `unexpected ${command} ${args.join(" ")}`,
      },
    ),
  );
  const fallback = vi.fn<(args: readonly string[]) => Promise<string>>();
  fallback.mockResolvedValue("from gh");
  return { run, fallback, api: localApi({ run }, ROOT, REPO, fallback) };
}

describe("localApi reads a file at a commit from local git, not gh", () => {
  it("answers a contents read with git show of the commit and path, in the repository root", async () => {
    const { api, run, fallback } = setup({
      "git show head2222:src/a.ts": ok("file text\n"),
    });

    expect(
      await api([...RAW, `repos/${REPO}/contents/src/a.ts?ref=${SHA}`]),
    ).toBe("file text\n");
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "git",
      ["show", "head2222:src/a.ts"],
      { cwd: ROOT },
    );
    expect(fallback).not.toHaveBeenCalled();
  });

  it("fails with a 404 message when the commit has no such file, so a reader that treats a missing file as absent still does", async () => {
    const { api } = setup({
      "git show head2222:gone.ts": {
        code: 128,
        stdout: "",
        stderr: "fatal: path 'gone.ts' does not exist in 'head2222'\n",
      },
    });

    await expect(
      api([...RAW, `repos/${REPO}/contents/gone.ts?ref=${SHA}`]),
    ).rejects.toThrow("HTTP 404: Not Found: gone.ts at head2222");
  });
});

describe("localApi answers a compare from local git", () => {
  it("names the merge base from git merge-base for the --jq merge-base form", async () => {
    const { api, fallback } = setup({
      "git merge-base base1111 head2222": ok("mb3333\n"),
    });

    expect(
      await api([
        "api",
        `repos/${REPO}/compare/${BASE}...${SHA}`,
        "--jq",
        ".merge_base_commit.sha",
      ]),
    ).toBe("mb3333\n");
    expect(fallback).not.toHaveBeenCalled();
  });

  it("answers the whole compare with the merge base and how far the head is behind the base", async () => {
    const { api } = setup({
      "git merge-base base1111 head2222": ok("mb3333\n"),
      "git rev-list --count head2222..base1111": ok("7\n"),
    });

    expect(
      JSON.parse(await api(["api", `repos/${REPO}/compare/${BASE}...${SHA}`])),
    ).toEqual({ merge_base_commit: { sha: "mb3333" }, behind_by: 7 });
  });

  it("fails naming git when it finds no merge base", async () => {
    const { api } = setup({
      "git merge-base base1111 head2222": {
        code: 1,
        stdout: "",
        stderr: "",
      },
    });

    await expect(
      api(["api", `repos/${REPO}/compare/${BASE}...${SHA}`]),
    ).rejects.toThrow("git finds no merge base of base1111 and head2222");
  });
});

describe("localApi leaves every other gh call to gh", () => {
  it("passes a PR or issue read, and a contents read of another repository, through to the fallback", async () => {
    const { api, run, fallback } = setup();

    expect(await api(["pr", "view", "42", "--json", "mergedAt"])).toBe(
      "from gh",
    );
    expect(
      await api([...RAW, `repos/other/repo/contents/a.ts?ref=${SHA}`]),
    ).toBe("from gh");
    expect(fallback).toHaveBeenCalledTimes(2);
    expect(run).not.toHaveBeenCalled();
  });
});
