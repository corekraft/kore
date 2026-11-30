import { vi } from "vitest";
// Fixtures shared by the writer budget's unit specs (writer-budget.spec.ts, writer-budget-audit.spec.ts).
// Not a unit: it builds test data only (ADR 0098).

import type { FileSystem } from "../runtime/index.js";
import type { GuardCall } from "./guard-evaluate.js";

/** The handoff text the budget's block or warning carries: what to do, and what is still allowed. */
export const HANDOFF_MESSAGE =
  "This writer has reached the handoff point of 80,000 cumulative tokens; the limit is 100,000. Stop the work now. Commit and push your branch: write the commit message to a file under .kore/report and run `git commit -F .kore/report/<file>`, since a commit command holding ( ) < > $ or a heredoc is stopped. Then write the handoff under .kore/report and run `node skills/bin/harness.mjs session report --outcome blocked --file <path>`. The handoff names the branch, the diff, the checks run and the remaining work. Until then only git status, diff, log, show, add, commit and push, the session report, and writes under .kore/report are allowed.";

/** A member the budget never calls: it reads files only through the mocked transcript reader and flag. */
const unused = (name: string) => (): Promise<never> =>
  Promise.reject(new Error(`${name} is not used by the writer budget`));

/** A typed file system with every member rejecting, so a call to any of them fails the case. */
export const budgetFs: FileSystem = {
  readLines: vi.fn<FileSystem["readLines"]>(),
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

/** A writer's tool call in session s1, with a transcript to count. */
export const writerCall = (
  tool: string,
  input: Record<string, unknown>,
): GuardCall => ({
  session_id: "s1",
  transcript_path: "/t/s1.jsonl",
  agent_type: "writer",
  tool_name: tool,
  tool_input: input,
});

/** A writer's Bash call for one command. */
export const bash = (command: string): GuardCall =>
  writerCall("Bash", { command });
