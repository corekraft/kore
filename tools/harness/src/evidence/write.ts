// Runs the named commands at a pull request's head commit and writes the Run part of its Evidence section (ADR 0195).
import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { mergeBaseOf, runAtMergeBase } from "./merge-base.js";
import {
  briefOf,
  changeOf,
  liveProofOf,
  missingPartsOf,
  profileOf,
  type LiveProof,
  type OutcomeReader,
  type Profile,
} from "./profile.js";
import {
  digestOf,
  NO_PROOF_SKIP,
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
import { runsOf } from "./write-runs.js";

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
  /** The Mermaid file the writer gave for the Diagram part, read as it is. */
  diagram?: { path: string; read: (path: string) => Promise<string> };
  /** The environment a contract's renders run in; KORE_ROOT is set to each checkout in turn. */
  env: Readonly<Record<string, string | undefined>>;
  /** Reads the outcome an idea records, by its number or slug, for a live proof's Proof part; absent where none is read. */
  recordedOutcome?: OutcomeReader;
  /** Signs the body with its sender line, or refuses it. */
  sign(body: string): { body: string } | { error: string };
}

export interface EvidenceResult {
  head: string;
  runs: Run[];
  /** The named tests at the merge base, when any were named. */
  proof?: Proof;
  /** The profile the section was written under, and where it came from. */
  profile: Profile;
}

interface View {
  headRefOid: string;
  body: string;
  /** The PR's base commit, read when a named test needs the merge base. */
  baseRefOid?: string;
  /** The names of the PR's labels, which a shape label chooses the profile by. */
  labels: string[];
  /** The PR's changed paths, which decide whether its change is docs-only (ADR 0195). */
  paths: string[];
}

/** The string under `key` of each entry of a gh JSON list; an entry with no such string is skipped. */
function fieldsOf(value: unknown, key: string): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((entry: unknown) => {
    const field: unknown =
      typeof entry === "object" && entry !== null
        ? Reflect.get(entry, key)
        : undefined;
    return typeof field === "string" ? [field] : [];
  });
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
    labels: fieldsOf(record["labels"], "name"),
    paths: fieldsOf(record["files"], "path"),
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
      "headRefOid,body,baseRefOid,labels,files",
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

/** The stated Proof line for an activation: the live-proof outcome it is gated on is recorded on kore-vps, not in the section (ADR 0194). */
const OUTCOME_SKIP =
  "Skipped: the live-proof outcome this change is gated on is recorded on kore-vps, not in this section (ADR 0194).";

/**
 * The Mermaid text the writer gave for the Diagram part, or undefined when no --diagram was given.
 * Refuses a file that cannot be read, or that holds nothing, since neither can show a diagram.
 */
async function diagramOf(input: EvidenceInput): Promise<string | undefined> {
  if (input.diagram === undefined) {
    return undefined;
  }
  const { path, read } = input.diagram;
  let text: string;
  try {
    text = await read(path);
  } catch (error) {
    throw new JudgeError(
      `harness pr evidence could not read the --diagram file ${path}: ${error instanceof Error ? error.message : String(error)}. Write the Mermaid diagram into that file, then rerun.`,
    );
  }
  if (text.trim() === "") {
    throw new JudgeError(
      `The --diagram file ${path} is empty, so it holds no diagram. Write the Mermaid diagram into it, then rerun harness pr evidence.`,
    );
  }
  return text;
}

/** The brief or the stated Proof line the profile gives the section, when its Proof part is not tests. */
function proofPartOf(
  profile: Profile,
  body: string,
): { brief?: number; proofSkip?: string } {
  if (profile.proof === "brief") {
    const brief = briefOf(body);
    return brief === undefined ? {} : { brief };
  }
  if (profile.proof === "none") {
    return { proofSkip: NO_PROOF_SKIP };
  }
  return profile.proof === "outcome" ? { proofSkip: OUTCOME_SKIP } : {};
}

/** The named tests run at the merge base, when a merge base was read and a test was named. */
async function proofOf(
  runner: Runner,
  input: EvidenceInput,
  head: string,
  mergeBase: string | undefined,
): Promise<Proof | undefined> {
  const tests = input.tests ?? [];
  if (mergeBase === undefined || tests.length === 0) {
    return undefined;
  }
  return runAtMergeBase(
    runner,
    { pr: input.pr, root: input.root },
    head,
    mergeBase,
    { setup: input.commands, tests },
  );
}

/**
 * The profile the PR is written under, the Diagram the writer gave it, and a live proof's counted
 * outcome. Refuses, before anything runs, a part the profile requires that the writer did not supply,
 * naming the flag that supplies it, and a live proof whose idea records no counted kore-vps outcome.
 */
async function partsFor(
  runner: Runner,
  input: EvidenceInput,
  view: View,
): Promise<{ profile: Profile; diagram?: string; live?: LiveProof }> {
  const change = await changeOf(runner, input, view.paths);
  const profile = profileOf(view.labels, view.body, change);
  const diagram = await diagramOf(input);
  const missing = missingPartsOf(profile, {
    diagram: diagram !== undefined,
    tests: input.tests ?? [],
    commands: input.commands,
    body: view.body,
  });
  const live =
    profile.proof === "live-outcome"
      ? await liveProofOf(view.body, input.recordedOutcome)
      : undefined;
  if (live !== undefined && !live.ok) {
    missing.push(live.reason);
  }
  if (missing.length > 0) {
    throw new JudgeError(
      `harness pr evidence refuses to write the Evidence section of PR #${input.pr}, so nothing ran or was posted. ${missing.join(" ")}`,
    );
  }
  return {
    profile,
    ...(diagram === undefined ? {} : { diagram }),
    ...(live === undefined ? {} : { live }),
  };
}

/**
 * Runs the commands at the head and the named tests at the merge base, then writes one Evidence
 * section into the body: the Run part with each command's exit code and output, the Diagram part
 * the writer gave or its stated skip, and the Proof part with each named test's verdict and output,
 * or the brief or stated skip its profile gives. Refuses, before anything runs, a part the profile
 * requires that the writer did not supply, and, before posting, a body with no declaration, a head
 * that cannot be checked out, a merge base this checkout cannot name, a body over GitHub's limit,
 * and any secret the scan finds.
 */
export async function writeEvidence(
  runner: Runner,
  input: EvidenceInput,
): Promise<EvidenceResult> {
  const view = await readView(runner, input);
  const { profile, diagram, live } = await partsFor(runner, input, view);
  const outcome = live?.ok === true ? live.outcome : undefined;
  const tests = input.tests ?? [];
  const site = { pr: input.pr, root: input.root };
  const contract = profile.name === "contract";
  const mergeBase =
    tests.length > 0 || contract
      ? await mergeBaseOf(runner, site, view.headRefOid, view.baseRefOid)
      : undefined;
  const runs = await runsOf(runner, {
    pr: input.pr,
    root: input.root,
    head: view.headRefOid,
    commands: input.commands,
    env: input.env,
    ...(contract && mergeBase !== undefined ? { contract: { mergeBase } } : {}),
  });
  const proof = await proofOf(runner, input, view.headRefOid, mergeBase);
  const section = renderSection({
    head: view.headRefOid,
    runs,
    ...(diagram === undefined ? {} : { diagram }),
    ...(proof === undefined ? {} : { proof }),
    ...(outcome === undefined ? {} : { outcome }),
    ...proofPartOf(profile, view.body),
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
  return {
    head: view.headRefOid,
    runs,
    ...(proof ? { proof } : {}),
    profile,
  };
}
