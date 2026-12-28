import { describe, expect, it, vi } from "vitest";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import {
  openAndWrite,
  printAlreadyOpen,
  printStop,
  type OpenPorts,
} from "./pr-from-result-open.js";
import type { ResultFacts } from "./pr-from-result-result.js";
import {
  alreadyOpen,
  prOpenMissing,
  prOpenRefused,
  stopBeforeCommit,
} from "./pr-from-result-text.js";

const BASE = "4bee0b200f93f911e2d812d923476c4a3845a0cf";
const DIGEST =
  "6295582f002b4360acbbecb57400bfe460cc2c36333c1e6ac142760527055c5e";
const BRANCH = "ticket-9304-result";
const ROOT = "/repo";
const WORKTREE = "/repo/.claude/worktrees/ticket-9304-result";
const REPO = "corekraft/kore";
const URL = "https://github.com/corekraft/kore/pull/88";

const result: ResultFacts = {
  file: "/inputs/result-9304.json",
  ticket: 9304,
  base: BASE,
  digest: DIGEST,
  paths: ["docs/a.md"],
  written: ["docs/a.md"],
};

const fakeDeps = (listed: string) => {
  const stdout = vi.fn();
  const run = vi.fn(async () => ({ code: 0, stdout: listed, stderr: "" }));
  const deps = { runner: { run }, stdout, root: vi.fn() } as unknown as CliDeps;
  return { deps, stdout };
};

const openPorts = (
  code: number,
): OpenPorts & { openRun: ReturnType<typeof vi.fn> } => ({
  openRun: vi.fn(async () => code),
});

const target = {
  root: ROOT,
  repo: REPO,
  branch: BRANCH,
  worktree: WORKTREE,
  result,
  ticket: { title: "Relay fix", url: "https://x/9304", body: "" },
  pattern: "dark-launched",
  sandboxRun: "run-9304-a",
};

describe("the check for a pull request of the branch, in every state", () => {
  it("prints the open pull request and reports that it did", async () => {
    const { deps, stdout } = fakeDeps(
      JSON.stringify([{ number: 88, url: URL, state: "OPEN" }]),
    );
    await expect(printAlreadyOpen(deps, ROOT, REPO, BRANCH)).resolves.toBe(
      true,
    );
    expect(stdout).toHaveBeenCalledWith(alreadyOpen(BRANCH, URL));
  });

  it("prints nothing and reports none when gh lists no pull request", async () => {
    const { deps, stdout } = fakeDeps("[]");
    await expect(printAlreadyOpen(deps, ROOT, REPO, BRANCH)).resolves.toBe(
      false,
    );
    expect(stdout).not.toHaveBeenCalled();
  });

  it("refuses a merged pull request of the branch, names it, and opens nothing", async () => {
    const { deps, stdout } = fakeDeps(
      JSON.stringify([{ number: 88, url: URL, state: "MERGED" }]),
    );
    await expect(printAlreadyOpen(deps, ROOT, REPO, BRANCH)).rejects.toThrow(
      `The branch ${BRANCH} already has a MERGED pull request: ${URL}, so nothing was opened;`,
    );
    expect(stdout).not.toHaveBeenCalled();
  });

  it("refuses a closed pull request of the branch, and names it", async () => {
    const { deps } = fakeDeps(
      JSON.stringify([{ number: 88, url: URL, state: "CLOSED" }]),
    );
    await expect(printAlreadyOpen(deps, ROOT, REPO, BRANCH)).rejects.toThrow(
      `already has a CLOSED pull request: ${URL}`,
    );
  });
});

describe("the message of a stop before the commit", () => {
  it("prints the stop message for the unpacked result", () => {
    const { deps, stdout } = fakeDeps("[]");
    printStop(deps, WORKTREE, result);
    expect(stdout).toHaveBeenCalledWith(stopBeforeCommit(WORKTREE, result));
  });
});

describe("the pull request that pr open opens", () => {
  it("passes the ticket title, pattern, issue and body, and prints the pull request URL", async () => {
    const { deps, stdout } = fakeDeps(
      JSON.stringify([{ number: 88, url: URL, state: "OPEN" }]),
    );
    const ports = openPorts(0);
    await openAndWrite(deps, ports, target);
    const call = ports.openRun.mock.calls[0]?.[0] as {
      options: Record<string, string>;
    };
    expect(call.options["title"]).toBe("Relay fix");
    expect(call.options["pattern"]).toBe("dark-launched");
    expect(call.options["issue"]).toBe("9304");
    expect(call.options["body"]).toContain("Sandbox run: run-9304-a");
    expect(stdout).toHaveBeenCalledWith(`${URL}\n`);
  });

  it("runs pr open in the result worktree, and gives the review the main checkout as its root", async () => {
    const { deps } = fakeDeps(
      JSON.stringify([{ number: 88, url: URL, state: "OPEN" }]),
    );
    const ports = openPorts(0);
    await openAndWrite(deps, ports, target);
    const call = ports.openRun.mock.calls[0]?.[0] as CommandContext;
    await expect(call.deps.root()).resolves.toBe(WORKTREE);
    await expect(call.deps.reviewRoot?.()).resolves.toBe(ROOT);
  });

  it("refuses in one sentence when pr open refuses, and prints no URL", async () => {
    const { deps, stdout } = fakeDeps("[]");
    await expect(openAndWrite(deps, openPorts(1), target)).rejects.toThrow(
      prOpenRefused(BRANCH),
    );
    expect(stdout).not.toHaveBeenCalled();
  });

  it("refuses in one sentence when pr open exits 0 but no pull request is listed", async () => {
    const { deps } = fakeDeps("[]");
    await expect(openAndWrite(deps, openPorts(0), target)).rejects.toThrow(
      prOpenMissing(BRANCH),
    );
  });
});
