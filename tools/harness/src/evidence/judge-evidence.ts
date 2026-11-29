// The judge-evidence findings of a pull request (ADR 0195): missing or stale evidence on its head,
// and each part its profile requires that the Evidence section leaves out. The judge's checklist
// reads them as one item, in audit until a person approves enforcing it.
import { JudgeError, type AuditFinding } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { evidenceAudits } from "./audit.js";
import { PROFILE_ITEM, profileFindings } from "./profile-match.js";
import { profileOf, type Profile } from "./profile.js";
import { sectionIn } from "./section.js";

export interface JudgeEvidenceInput {
  pr: number;
  /** The `owner/name` every gh call names. */
  repo: string;
  /** The repository root; gh runs there. */
  root: string;
  /** The head commit the judge's verdict covers. */
  head: string;
}

const FIX = "Check `gh auth status`, then rerun.";

/** One field of a parsed gh JSON value; undefined when the value is not an object. */
const fieldOf = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null
    ? Reflect.get(value, key)
    : undefined;

/** The PR's body and label names, as gh reports them. */
async function readView(
  runner: Runner,
  input: JudgeEvidenceInput,
): Promise<{ body: string; labels: string[] }> {
  const done = await runner.run(
    "gh",
    [
      "pr",
      "view",
      String(input.pr),
      "--repo",
      input.repo,
      "--json",
      "body,labels",
    ],
    { cwd: input.root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `gh pr view failed for PR #${input.pr}: ${done.stderr.trim()}. ${FIX}`,
    );
  }
  let view: unknown;
  try {
    view = JSON.parse(done.stdout);
  } catch {
    view = undefined;
  }
  const body = fieldOf(view, "body");
  if (typeof body !== "string") {
    throw new JudgeError(
      `gh returned unreadable output for PR #${input.pr}. ${FIX}`,
    );
  }
  const labels = fieldOf(view, "labels");
  return {
    body,
    labels: (Array.isArray(labels) ? labels : []).flatMap((label: unknown) => {
      const name = fieldOf(label, "name");
      return typeof name === "string" ? [name] : [];
    }),
  };
}

/** The profile the PR is written under, or the finding that says why none can be chosen. */
function profileFor(
  pr: number,
  labels: readonly string[],
  body: string,
): Profile | AuditFinding {
  try {
    return profileOf(labels, body);
  } catch (error) {
    if (!(error instanceof JudgeError)) {
      throw error;
    }
    return {
      item: PROFILE_ITEM,
      file: "PR labels",
      detail: error.message,
      fix: `fix the PR's shape label or Safety pattern line, then run harness pr evidence ${pr}`,
    };
  }
}

/**
 * Every judge-evidence finding for the PR at the given head: none when its kore/evidence status
 * matches the body's section and the section carries every part its profile requires. A body with
 * no section is already named by the status audit, so no profile is read for it.
 */
export async function judgeEvidence(
  runner: Runner,
  input: JudgeEvidenceInput,
): Promise<AuditFinding[]> {
  const { body, labels } = await readView(runner, input);
  const audits = await evidenceAudits(runner, { ...input, body });
  const section = sectionIn(body);
  if (section === undefined) {
    return audits;
  }
  const profile = profileFor(input.pr, labels, body);
  return "item" in profile
    ? [...audits, profile]
    : [...audits, ...profileFindings(input.pr, profile, section)];
}
