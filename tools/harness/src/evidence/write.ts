// Runs the named commands at a pull request's head commit and writes the Run part of its Evidence section (ADR 0195).
import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import {
  addCheckout,
  checkoutDir,
  removeCheckout,
  runCommands,
} from "./checkout.js";
import { mergeBaseOf, runAtMergeBase } from "./merge-base.js";
import {
  digestOf,
  renderSection,
  hasDeclaration,
  spliceSection,
  type Proof,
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
  /** Each named test, run in order at the merge base with only the test files applied. */
  tests?: readonly string[];
  /** Signs the body with its sender line, or refuses it. */
  sign(body: string): { body: string } | { error: string };
}

export interface EvidenceResult {
  head: string;
  runs: Run[];
  /** The named tests at the merge base, when any were named. */
  proof?: Proof;
}

interface View {
  headRefOid: string;
  body: string;
  /** The PR's base commit, read when a named test needs the merge base. */
  baseRefOid?: string;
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
  const base = record["baseRefOid"];
  return {
    headRefOid: record["headRefOid"],
    body: record["body"],
    ...(typeof base === "string" ? { baseRefOid: base } : {}),
  };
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
      "headRefOid,body,baseRefOid",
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
  const site = { pr: input.pr, root: input.root };
  const dir = checkoutDir(site, "", head);
  await addCheckout(runner, site, dir, head, "head");
  try {
    return await runCommands(runner, dir, input.commands);
  } finally {
    await removeCheckout(runner, site, dir);
  }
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
 * Runs the commands at the head and the named tests at the merge base, then writes one Evidence
 * section into the body: the Run part with each command's exit code and output, the Diagram skip
 * line, and the Proof part with each named test's verdict and output, or its skip line when no test
 * is named. Refuses, before posting, a body with no declaration, a head that cannot be checked out,
 * a merge base this checkout cannot name, a body over GitHub's limit, and any secret the scan finds.
 */
export async function writeEvidence(
  runner: Runner,
  input: EvidenceInput,
): Promise<EvidenceResult> {
  const view = await readView(runner, input);
  const site = { pr: input.pr, root: input.root };
  const tests = input.tests ?? [];
  const mergeBase =
    tests.length > 0
      ? await mergeBaseOf(runner, site, view.headRefOid, view.baseRefOid)
      : undefined;
  const runs = await runAtHead(runner, input, view.headRefOid);
  const proof =
    mergeBase === undefined
      ? undefined
      : await runAtMergeBase(runner, site, view.headRefOid, mergeBase, tests);
  const section = renderSection({
    head: view.headRefOid,
    runs,
    ...(proof === undefined ? {} : { proof }),
  });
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
  return { head: view.headRefOid, runs, ...(proof ? { proof } : {}) };
}
