import { JudgeError, verdictHeads, type AuditFinding } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { EvidenceReadError } from "./read-error.js";
import { digestOf, sectionIn } from "./section.js";
import { EVIDENCE_STATUS } from "./status.js";

export const MISSING_ITEM = "evidence-missing";
export const STALE_ITEM = "evidence-stale";

export interface EvidenceAuditInput {
  pr: number;
  repo: string;
  root: string;
  head: string;
  body: string;
  carry?: { base: string };
}

const short = (sha: string): string => sha.slice(0, 12);

const REWRITE = (pr: number): string =>
  `run harness pr evidence ${pr} --run '<command>' to rewrite the Evidence section and post the ${EVIDENCE_STATUS} status on the head`;
const WRITE = (pr: number): string =>
  `run harness pr evidence ${pr} --run '<command>' to write the Evidence section and post the ${EVIDENCE_STATUS} status on the head`;

function fieldOf(value: unknown, key: string): string {
  if (typeof value !== "object" || value === null) {
    return "";
  }
  const field: unknown = Reflect.get(value, key);
  return typeof field === "string" ? field : "";
}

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
    throw new EvidenceReadError(
      `gh api could not read ${what} for PR #${input.pr}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun harness pr check ${input.pr}.`,
    );
  }
  return done.stdout;
}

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

function digestFinding(
  input: EvidenceAuditInput,
  description: string,
  sha: string,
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
      detail: `the ${EVIDENCE_STATUS} digest on ${short(sha)} does not match the Evidence section${why}`,
      fix: REWRITE(input.pr),
    },
  ];
}

export async function evidenceAudits(
  runner: Runner,
  input: EvidenceAuditInput,
): Promise<AuditFinding[]> {
  const onHead = await evidenceOn(runner, input, input.head);
  if (onHead !== undefined) {
    return digestFinding(input, onHead, input.head);
  }
  const earlier = (await commitsOf(runner, input))
    .reverse()
    .filter((c) => c !== input.head);
  const carried =
    input.carry === undefined
      ? []
      : await verdictHeads(runner, {
          root: input.root,
          repo: input.repo,
          base: input.carry.base,
          head: input.head,
          earlierHeads: earlier,
          carryOn: true,
        });
  for (const sha of earlier) {
    const description = await evidenceOn(runner, input, sha);
    if (description !== undefined) {
      return carried.includes(sha)
        ? digestFinding(input, description, sha)
        : [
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
