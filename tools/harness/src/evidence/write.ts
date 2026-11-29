// Runs the named commands at a pull request's head commit and writes the Run part of its Evidence section (ADR 0195).
import { join } from "node:path";
import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import {
  digestOf,
  renderSection,
  hasDeclaration,
  spliceSection,
  type Run,
} from "./section.js";
import { postEvidenceStatus, stateOf } from "./status.js";
import {
  SCAN_ARGS,
  FINDINGS_EXIT,
  findingMessage,
  findingsOf,
} from "./scan.js";

/** GitHub's limit on a pull request body, in characters. */
export const BODY_LIMIT = 65_536;

export interface EvidenceInput {
  pr: number;
  /** The `owner/name` every gh call names. */
  repo: string;
  /** The repository root; the clean checkout is made under it. */
  root: string;
  /** Each command, run in order in the clean checkout of the head. */
  commands: readonly string[];
  /** Signs the body with its sender line, or refuses it. */
  sign(body: string): { body: string } | { error: string };
}

export interface EvidenceResult {
  head: string;
  runs: Run[];
}

interface View {
  headRefOid: string;
  body: string;
}

function viewOf(stdout: string, pr: number): View {
  let view: unknown;
  try {
    view = JSON.parse(stdout);
  } catch {
    view = undefined;
  }
  const record = view as Record<string, unknown> | null;
  if (
    typeof record !== "object" ||
    record === null ||
    typeof record["headRefOid"] !== "string" ||
    typeof record["body"] !== "string"
  ) {
    throw new JudgeError(
      `gh returned unreadable output for PR #${pr}. Check \`gh auth status\`, then rerun harness pr evidence.`,
    );
  }
  return { headRefOid: record["headRefOid"], body: record["body"] };
}

async function readView(runner: Runner, input: EvidenceInput): Promise<View> {
  const done = await runner.run(
    "gh",
    [
      "pr",
      "view",
      String(input.pr),
      "--repo",
      input.repo,
      "--json",
      "headRefOid,body",
    ],
    { cwd: input.root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `gh pr view failed for PR #${input.pr}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun harness pr evidence.`,
    );
  }
  const view = viewOf(done.stdout, input.pr);
  if (!hasDeclaration(view.body)) {
    throw new JudgeError(
      "The PR body has no Safety pattern line, so there is no declaration to place the Evidence section before. Open the PR with harness pr open, which writes one.",
    );
  }
  return view;
}

/** Runs each command in a detached checkout of the head, removed again whatever happens. */
async function runAtHead(
  runner: Runner,
  input: EvidenceInput,
  head: string,
): Promise<Run[]> {
  const dir = join(
    input.root,
    ".kore",
    "evidence",
    `pr-${input.pr}-${head.slice(0, 12)}`,
  );
  const add = await runner.run(
    "git",
    ["worktree", "add", "--detach", dir, head],
    { cwd: input.root },
  );
  if (add.code !== 0) {
    throw new JudgeError(
      `Cannot check out the head ${head.slice(0, 12)} of PR #${input.pr}: ${add.stderr.trim()}. Fetch the head commit into this checkout, or remove a stale checkout at ${dir} with git worktree remove --force, then rerun harness pr evidence.`,
    );
  }
  const runs: Run[] = [];
  try {
    for (const command of input.commands) {
      // stderr joins stdout in one stream, in the order the command wrote it.
      const done = await runner.run("bash", ["-c", `exec 2>&1\n${command}`], {
        cwd: dir,
      });
      runs.push({
        command,
        code: done.code,
        output: done.stdout + done.stderr,
      });
    }
  } finally {
    await runner.run("git", ["worktree", "remove", "--force", dir], {
      cwd: input.root,
    });
  }
  return runs;
}

/** Scans the body the way `mise run scan-secrets` does; a hit, or a scanner that cannot run, is a refusal. */
async function scanBody(
  runner: Runner,
  root: string,
  body: string,
): Promise<void> {
  const done = await runner.run("trufflehog", [...SCAN_ARGS], {
    input: body,
    cwd: root,
  });
  if (done.code === FINDINGS_EXIT) {
    const [first] = findingsOf(done.stdout);
    throw new JudgeError(
      first === undefined
        ? "The secret scan flagged the body but did not name the finding, so nothing was posted. Remove any secret from the command or its output, then rerun harness pr evidence."
        : findingMessage(body, first),
    );
  }
  if (done.code !== 0) {
    throw new JudgeError(
      `The secret scan could not scan the body (exit ${done.code}): ${done.stderr.trim() || "no output"}. Nothing was posted. Install the pinned scanner with mise (mise install), then rerun harness pr evidence.`,
    );
  }
}

/**
 * Runs the commands at the head, then writes one Evidence section into the body: the Run part
 * with each command's exit code and output, and the Diagram and Proof skip lines. Refuses,
 * before posting, a body with no declaration, a head that cannot be checked out, a body over
 * GitHub's limit, and any secret the scan finds.
 */
export async function writeEvidence(
  runner: Runner,
  input: EvidenceInput,
): Promise<EvidenceResult> {
  const view = await readView(runner, input);
  const runs = await runAtHead(runner, input, view.headRefOid);
  const section = renderSection({ head: view.headRefOid, runs });
  const spliced = spliceSection(view.body, section);
  if ("error" in spliced) {
    throw new JudgeError(spliced.error);
  }
  const signed = input.sign(spliced.body);
  if ("error" in signed) {
    throw new JudgeError(signed.error);
  }
  if (signed.body.length > BODY_LIMIT) {
    throw new JudgeError(
      `The evidence body is ${signed.body.length} characters, over GitHub's ${BODY_LIMIT}-character limit, so nothing was posted. Name fewer commands, or commands with shorter output, then rerun harness pr evidence.`,
    );
  }
  await scanBody(runner, input.root, signed.body);
  const edit = await runner.run(
    "gh",
    ["pr", "edit", String(input.pr), "--repo", input.repo, "--body-file", "-"],
    { cwd: input.root, input: signed.body },
  );
  if (edit.code !== 0) {
    throw new JudgeError(
      `gh pr edit failed for PR #${input.pr}: ${edit.stderr.trim()}. Check \`gh auth status\`, then rerun harness pr evidence.`,
    );
  }
  await postEvidenceStatus(runner, {
    pr: input.pr,
    repo: input.repo,
    root: input.root,
    head: view.headRefOid,
    state: stateOf(runs),
    digest: digestOf(section),
  });
  return { head: view.headRefOid, runs };
}
