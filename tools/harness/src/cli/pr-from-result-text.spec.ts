import { describe, expect, it } from "vitest";
import {
  alreadyOpen,
  bodyOf,
  prOpenMissing,
  prOpenRefused,
  pullClosed,
  said,
  stopBeforeCommit,
} from "./pr-from-result-text.js";

const BASE = "4bee0b200f93f911e2d812d923476c4a3845a0cf";
const DIGEST =
  "6295582f002b4360acbbecb57400bfe460cc2c36333c1e6ac142760527055c5e";
const BRANCH = "ticket-9304-result";

const result = {
  file: "/inputs/result-9304.json",
  ticket: 9304,
  base: BASE,
  digest: DIGEST,
  paths: ["docs/a.md", "apps/relay.py"],
  written: ["docs/a.md", "apps/relay.py"],
};

describe("the text of a refusal, quoted from a tool", () => {
  it("collapses the white space of a message and puts it in quotes", () => {
    expect(said("  first line\n  second   line ")).toBe(
      '"first line second line"',
    );
  });
});

describe("the body of the pull request", () => {
  const body = bodyOf(
    result,
    { title: "Relay fix", url: "https://x/9304", body: "" },
    "run-9304-a",
  );

  it("names the ticket with its link and the sandbox run", () => {
    expect(body).toContain("Ticket: [Relay fix](https://x/9304)");
    expect(body).toContain("Sandbox run: run-9304-a");
  });

  it("holds the sandbox sentence and says the lead runs the evidence after the diff", () => {
    expect(body).toContain(
      "This pull request was written by Claude Code in an agent sandbox. The lead runs the evidence after the lead reads the diff.",
    );
  });

  it("names the base, the digest and each changed file", () => {
    expect(body).toContain(`Base: ${BASE}`);
    expect(body).toContain(`Digest: ${DIGEST}`);
    expect(body).toContain("- `docs/a.md`\n- `apps/relay.py`");
  });
});

describe("the message after the unpack, before a commit", () => {
  it("names the worktree, the digest and the rerun, and says nothing was committed", () => {
    const text = stopBeforeCommit(
      "/repo/.claude/worktrees/ticket-9304-result",
      result,
    );
    expect(text).toContain("/repo/.claude/worktrees/ticket-9304-result");
    expect(text).toContain(`--digest ${DIGEST} to commit`);
    expect(text).toContain("Nothing was committed or pushed.");
  });

  it("prints the diff command with a dot for the paths, so no changed path becomes a command", () => {
    const text = stopBeforeCommit("/repo/worktree", result);
    expect(text).toContain("git -C /repo/worktree add --intent-to-add -- . &&");
    expect(text).not.toContain("docs/a.md");
    expect(text).not.toContain("apps/relay.py");
  });
});

describe("the refusals of pr open, in one sentence each", () => {
  it("says the branch stays pushed and how to rerun when pr open refuses", () => {
    expect(prOpenRefused(BRANCH)).toBe(
      `harness pr open refused the pull request, so none was opened and the branch ${BRANCH} stays pushed; fix the reason shown above, then rerun harness pr from-result with the same arguments.`,
    );
  });

  it("says which gh command to check when pr open left no pull request", () => {
    expect(prOpenMissing(BRANCH)).toContain(
      `check gh pr list --head ${BRANCH}`,
    );
  });

  it("names a closed or merged pull request of the branch, and says what to do", () => {
    expect(pullClosed(BRANCH, "MERGED", "https://x/pull/88")).toBe(
      `The branch ${BRANCH} already has a MERGED pull request: https://x/pull/88, so nothing was opened; open a new branch for a new result, or reopen that pull request, then rerun.`,
    );
  });

  it("prints the open pull request and says nothing changed", () => {
    expect(alreadyOpen(BRANCH, "https://x/pull/88")).toBe(
      `The branch ${BRANCH} has an open pull request: https://x/pull/88. Nothing was changed.\n`,
    );
  });
});
