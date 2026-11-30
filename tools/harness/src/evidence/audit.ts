// The change-evidence audit items of `pr check` (ADR 0195): a head with no kore/evidence status, a
// status that sits on an earlier commit, or a digest that does not match the body's Evidence
// section. They are audit items: the writer reads them, and no one fails the check on them.
import { JudgeError, type AuditFinding } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { digestOf, sectionIn } from "./section.js";
import { EVIDENCE_STATUS } from "./status.js";

export const MISSING_ITEM = "evidence-missing";
export const STALE_ITEM = "evidence-stale";

export interface EvidenceAuditInput {
  pr: number;
  /** The `owner/name` every gh call names. */
  repo: string;
  /** The repository root; gh runs there. */
  root: string;
  /** The PR's head commit, the one the check is for. */
  head: string;
  /** The PR body as it stands now. */
  body: string;
}

const short = (sha: string): string => sha.slice(0, 12);

const REWRITE = (pr: number): string =>
  `run harness pr evidence ${pr} --run '<command>' to rewrite the Evidence section and post the ${EVIDENCE_STATUS} status on the head`;
const WRITE = (pr: number): string =>
  `run harness pr evidence ${pr} --run '<command>' to write the Evidence section and post the ${EVIDENCE_STATUS} status on the head`;

/** A string field of one gh JSON object, or empty when it is absent or not a string. */
function fieldOf(value: unknown, key: string): string {
  if (typeof value !== "object" || value === null) {
    return "";
  }
  const field: unknown = Reflect.get(value, key);
  return typeof field === "string" ? field : "";
}

/** gh's JSON array, or a refusal that names the read that returned no list. */
function listOf(stdout: string, what: string, pr: number): unknown[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    parsed = undefined;
  }
  if (!Array.isArray(parsed)) {
    throw new JudgeError(
      `gh returned unreadable ${what} for PR #${pr}. Check \`gh auth status\`, then rerun harness pr check ${pr}.`,
    );
  }
  return parsed;
}

async function ghRead(
  runner: Runner,
  input: EvidenceAuditInput,
  path: string,
  what: string,
): Promise<string> {
  const done = await runner.run("gh", ["api", path], { cwd: input.root });
  if (done.code !== 0) {
    throw new JudgeError(
      `gh api could not read ${what} for PR #${input.pr}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun harness pr check ${input.pr}.`,
    );
  }
  return done.stdout;
}

/** The newest kore/evidence status of a commit, read from its statuses; undefined when it has none. */
async function evidenceOn(
  runner: Runner,
  input: EvidenceAuditInput,
  sha: string,
): Promise<string | undefined> {
  const out = await ghRead(
    runner,
    input,
    `repos/${input.repo}/commits/${sha}/statuses?per_page=100`,
    `the statuses of ${short(sha)}`,
  );
  const newest = listOf(out, `the statuses of ${short(sha)}`, input.pr)
    .filter((item) => fieldOf(item, "context") === EVIDENCE_STATUS)
    .map((item) => ({
      description: fieldOf(item, "description"),
      created: fieldOf(item, "created_at"),
    }))
    .sort((a, b) => b.created.localeCompare(a.created))[0];
  return newest?.description;
}

/** The PR's commits, oldest first, as gh lists them. */
async function commitsOf(
  runner: Runner,
  input: EvidenceAuditInput,
): Promise<string[]> {
  const out = await ghRead(
    runner,
    input,
    `repos/${input.repo}/pulls/${input.pr}/commits?per_page=100`,
    `the commits of PR #${input.pr}`,
  );
  return listOf(out, `the commits of PR #${input.pr}`, input.pr)
    .map((item) => fieldOf(item, "sha"))
    .filter((sha) => sha !== "");
}

/** The head's digest against the body's section: a mismatch, or no section, is stale. */
function digestFinding(
  input: EvidenceAuditInput,
  description: string,
): AuditFinding[] {
  const section = sectionIn(input.body);
  if (section !== undefined && digestOf(section) === description) {
    return [];
  }
  const why =
    section === undefined
      ? ", because the body has no Evidence section"
      : " in the body";
  return [
    {
      item: STALE_ITEM,
      file: "PR body",
      detail: `the ${EVIDENCE_STATUS} digest on ${short(input.head)} does not match the Evidence section${why}`,
      fix: REWRITE(input.pr),
    },
  ];
}

/**
 * The evidence findings for a PR's head: nothing when the head's kore/evidence digest matches the
 * body's Evidence section. Otherwise stale when the status sits on an earlier commit, and missing
 * when no commit of the PR carries one. Reads the head's statuses first, and the earlier commits'
 * only when the head has none.
 */
export async function evidenceAudits(
  runner: Runner,
  input: EvidenceAuditInput,
): Promise<AuditFinding[]> {
  const onHead = await evidenceOn(runner, input, input.head);
  if (onHead !== undefined) {
    return digestFinding(input, onHead);
  }
  const earlier = (await commitsOf(runner, input)).reverse();
  for (const sha of earlier.filter((c) => c !== input.head)) {
    if ((await evidenceOn(runner, input, sha)) !== undefined) {
      return [
        {
          item: STALE_ITEM,
          file: "kore/evidence status",
          detail: `the ${EVIDENCE_STATUS} status is on ${short(sha)}, an earlier commit, not the head ${short(input.head)}`,
          fix: REWRITE(input.pr),
        },
      ];
    }
  }
  return [
    {
      item: MISSING_ITEM,
      file: "kore/evidence status",
      detail: `no ${EVIDENCE_STATUS} status on head ${short(input.head)} or on an earlier commit of PR #${input.pr}`,
      fix: WRITE(input.pr),
    },
  ];
}
