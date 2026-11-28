// The writer token budget (idea 0088): a writer past the handoff point is stopped with a
// handoff. The transcript reader, the local flag, the block helper and the file system are
// mocked (ADR 0098).

import { tmpdir } from "node:os";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { readTokens } from "./feedback-tokens.js";
import { localFlagOn } from "./guard-local-flag.js";
import type { GuardCall } from "./guard-evaluate.js";
import { block, type Hit, type Verdict } from "./guard-verdict.js";
import {
  BUDGET_RULE,
  HANDOFF_TOKENS,
  WRITER_BUDGET_FLAG,
  budgetStateFile,
  withWriterBudget,
  writerBudgetHit,
} from "./writer-budget.js";

vi.mock("./feedback-tokens.js", () => ({ readTokens: vi.fn() }));
vi.mock("./guard-local-flag.js", () => ({ localFlagOn: vi.fn() }));
vi.mock("./guard-verdict.js", () => ({ block: vi.fn() }));

/** The handoff text the budget's block carries: what to do, and what is still allowed. */
const HANDOFF_MESSAGE =
  "This writer has reached the handoff point of 80,000 cumulative tokens; the limit is 100,000. Stop the work now. Commit and push your branch: write the commit message to a file under .kore/report and run `git commit -F .kore/report/<file>`, since a commit command holding ( ) < > $ or a heredoc is stopped. Then write the handoff under .kore/report and run `node skills/bin/harness.mjs session report --outcome blocked --file <path>`. The handoff names the branch, the diff, the checks run and the remaining work. Until then only git status, diff, log, show, add, commit and push, the session report, and writes under .kore/report are allowed.";
/** What the mocked block helper builds, so a stop is the budget's block and nothing else. */
const BUDGET_BLOCK: Hit = {
  action: "block",
  rule: BUDGET_RULE,
  message: "the budget's block",
};

const ROOT = "/repo";
/** A member the budget never calls: it reads files only through the mocked transcript reader and flag. */
const unused = (name: string) => (): Promise<never> =>
  Promise.reject(new Error(`${name} is not used by the writer budget`));
/** A typed file system with every member rejecting, so a call to any of them fails the case. */
const fs: FileSystem = {
  readFile: unused("readFile"),
  writeFile: unused("writeFile"),
  createFile: unused("createFile"),
  appendFile: unused("appendFile"),
  exists: unused("exists"),
  readdir: unused("readdir"),
  remove: unused("remove"),
  readlink: unused("readlink"),
  mtimeMs: unused("mtimeMs"),
  isDirectory: unused("isDirectory"),
  readHead: unused("readHead"),
  readFrom: unused("readFrom"),
  hasGlobMatch: unused("hasGlobMatch"),
};

const writerCall = (
  tool: string,
  input: Record<string, unknown>,
): GuardCall => ({
  session_id: "s1",
  transcript_path: "/t/s1.jsonl",
  agent_type: "writer",
  tool_name: tool,
  tool_input: input,
});
const bash = (command: string) => writerCall("Bash", { command });

/** The transcript reads a writer at `tokens` cumulative tokens. */
const atTokens = (tokens: number) =>
  vi.mocked(readTokens).mockResolvedValue({ total: tokens, grew: true });

beforeEach(() => {
  vi.mocked(localFlagOn).mockResolvedValue(true);
  vi.mocked(block).mockReturnValue(BUDGET_BLOCK);
  atTokens(0);
});

describe("writer token budget: the handoff point", () => {
  it("sets the handoff point at 80,000 tokens, under the 100,000 limit", () => {
    expect(HANDOFF_TOKENS).toBe(80_000);
  });

  it("lets a writer under the handoff point keep working", async () => {
    atTokens(HANDOFF_TOKENS - 1);

    expect(await writerBudgetHit(bash("npm test"), fs, ROOT)).toBeNull();
    expect(block).not.toHaveBeenCalled();
  });

  it("stops a writer at the handoff point with the budget rule and the handoff text", async () => {
    atTokens(HANDOFF_TOKENS);

    expect(await writerBudgetHit(bash("npm test"), fs, ROOT)).toBe(
      BUDGET_BLOCK,
    );
    expect(block).toHaveBeenCalledExactlyOnceWith(BUDGET_RULE, HANDOFF_MESSAGE);
    expect(BUDGET_RULE).toBe("writer-token-budget");
  });
});

describe("writer token budget: who and when", () => {
  it("never stops a session that is not a writer", async () => {
    atTokens(HANDOFF_TOKENS + 5_000);

    expect(
      await writerBudgetHit(
        { ...bash("npm test"), agent_type: "judge" },
        fs,
        ROOT,
      ),
    ).toBeNull();
    expect(
      await writerBudgetHit(
        { ...bash("npm test"), agent_type: undefined },
        fs,
        ROOT,
      ),
    ).toBeNull();
  });

  it("does nothing, and reads no transcript, while the local flag is off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    atTokens(HANDOFF_TOKENS + 5_000);

    expect(await writerBudgetHit(bash("npm test"), fs, ROOT)).toBeNull();
    expect(readTokens).not.toHaveBeenCalled();
  });

  it("reads the flag from the local overlay under the root", async () => {
    await writerBudgetHit(bash("npm test"), fs, ROOT);

    expect(localFlagOn).toHaveBeenCalledWith(fs, ROOT, WRITER_BUDGET_FLAG);
    expect(WRITER_BUDGET_FLAG).toBe("writer-token-budget");
  });

  it("counts the writer's transcript from its own state file, never the stop hook's", async () => {
    await writerBudgetHit(bash("npm test"), fs, ROOT);

    expect(readTokens).toHaveBeenCalledWith(
      fs,
      "/t/s1.jsonl",
      budgetStateFile("s1"),
    );
    expect(budgetStateFile("s1")).toBe(`${tmpdir()}/kore-budget-s1.json`);
  });

  it("lets a call through when the transcript has no path to count", async () => {
    atTokens(HANDOFF_TOKENS + 5_000);
    const noPath = { ...bash("npm test"), transcript_path: undefined };

    expect(await writerBudgetHit(noPath, fs, ROOT)).toBeNull();
  });
});

describe("writer token budget: the verdict the guard gives", () => {
  const ruleBlock: Verdict = {
    action: "block",
    rule: "secret-path",
    message: "[guard:secret-path] read it by hand",
  };
  const ruleWarning: Verdict = {
    action: "warn",
    rule: "bare-glob",
    message: "[guard:bare-glob] quote the glob",
  };

  it("keeps a rule's own block, and reads no transcript for it", async () => {
    atTokens(HANDOFF_TOKENS + 5_000);

    expect(
      await withWriterBudget(ruleBlock, bash("npm test"), fs, ROOT),
    ).toEqual(ruleBlock);
    expect(readTokens).not.toHaveBeenCalled();
  });

  it("stops a call the rules allow once the budget stops it", async () => {
    atTokens(HANDOFF_TOKENS);

    expect(
      await withWriterBudget({ action: "allow" }, bash("npm test"), fs, ROOT),
    ).toBe(BUDGET_BLOCK);
    expect(block).toHaveBeenCalledWith(BUDGET_RULE, HANDOFF_MESSAGE);
  });

  it("lets an allowed call through under the handoff point", async () => {
    atTokens(HANDOFF_TOKENS - 1);

    expect(
      await withWriterBudget({ action: "allow" }, bash("npm test"), fs, ROOT),
    ).toEqual({ action: "allow" });
  });

  it("lets a warning stand under the handoff point, and replaces it with the budget's block past it", async () => {
    atTokens(HANDOFF_TOKENS - 1);
    expect(
      await withWriterBudget(ruleWarning, bash("npm test"), fs, ROOT),
    ).toEqual(ruleWarning);

    atTokens(HANDOFF_TOKENS);
    expect(
      await withWriterBudget(ruleWarning, bash("npm test"), fs, ROOT),
    ).toBe(BUDGET_BLOCK);
  });
});

describe("writer token budget: the handoff allowlist", () => {
  beforeEach(() => atTokens(HANDOFF_TOKENS));

  it.each([
    "git status",
    "git diff origin/main...HEAD",
    "git log --oneline -3",
    "git add -A",
    "git commit -m 'wip: budget handoff'",
    "git push -u origin issue-1988-budget",
    "node skills/bin/harness.mjs session report --outcome blocked --file .kore/report/handoff.md",
  ])("lets the handoff run `%s`", async (command) => {
    expect(await writerBudgetHit(bash(command), fs, ROOT)).toBeNull();
    expect(block).not.toHaveBeenCalled();
  });

  it.each([
    "npm test",
    "git reset --hard",
    "git status && rm -rf src",
    "git status; npm test",
    "git status | tee out.txt",
    "git status $(whoami)",
    "node skills/bin/harness.mjs pr open --title x",
  ])("stops `%s` at the handoff point", async (command) => {
    expect(await writerBudgetHit(bash(command), fs, ROOT)).toBe(BUDGET_BLOCK);
  });

  it("lets the handoff commit from a message file under .kore/report", async () => {
    expect(
      await writerBudgetHit(
        bash("git commit -F .kore/report/msg.txt"),
        fs,
        ROOT,
      ),
    ).toBeNull();
    expect(block).not.toHaveBeenCalled();
  });

  it("stops a commit whose -m message holds parentheses, with the hint to commit from a file", async () => {
    const scoped = bash("git commit -m 'feat(harness): hand back'");

    expect(await writerBudgetHit(scoped, fs, ROOT)).toBe(BUDGET_BLOCK);
    expect(block).toHaveBeenCalledExactlyOnceWith(BUDGET_RULE, HANDOFF_MESSAGE);
    expect(HANDOFF_MESSAGE).toContain(
      "write the commit message to a file under .kore/report and run `git commit -F .kore/report/<file>`",
    );
  });

  it("lets a write under .kore/report through", async () => {
    const write = writerCall("Write", {
      file_path: "/w/.kore/report/handoff.md",
    });

    expect(await writerBudgetHit(write, fs, ROOT)).toBeNull();
    expect(block).not.toHaveBeenCalled();
  });

  it("stops a write outside .kore/report, and a write that climbs out of it", async () => {
    const source = writerCall("Edit", {
      file_path: "/w/tools/harness/src/a.ts",
    });
    const climb = writerCall("Write", {
      file_path: "/w/.kore/report/../../a.ts",
    });

    expect(await writerBudgetHit(source, fs, ROOT)).toBe(BUDGET_BLOCK);
    expect(await writerBudgetHit(climb, fs, ROOT)).toBe(BUDGET_BLOCK);
  });

  it("stops a read at the handoff point", async () => {
    const read = writerCall("Read", { file_path: "/w/AGENTS.md" });

    expect(await writerBudgetHit(read, fs, ROOT)).toBe(BUDGET_BLOCK);
  });
});
