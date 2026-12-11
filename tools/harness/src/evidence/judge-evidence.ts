import { JudgeError, type AuditFinding } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { evidenceAudits } from "./audit.js";
import { EvidenceReadError } from "./read-error.js";
import {
  PROFILE_ITEM,
  profileFindings,
  unprovenFindings,
} from "./profile-match.js";
import { changeOf, profileOf, type Change, type Profile } from "./profile.js";
import { sectionIn } from "./section.js";

export interface JudgeEvidenceInput {
  pr: number;
  repo: string;
  root: string;
  head: string;
  valid?: boolean;
  carryOn?: boolean;
}

const FIX = "Check `gh auth status`, then rerun.";

const fieldOf = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null
    ? Reflect.get(value, key)
    : undefined;

async function readView(
  runner: Runner,
  input: JudgeEvidenceInput,
): Promise<{ body: string; base: string; labels: string[]; paths: string[] }> {
  const done = await runner.run(
    "gh",
    [
      "pr",
      "view",
      String(input.pr),
      "--repo",
      input.repo,
      "--json",
      "body,labels,files,baseRefName",
    ],
    { cwd: input.root },
  );
  if (done.code !== 0) {
    throw new EvidenceReadError(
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
  const base = fieldOf(view, "baseRefName");
  const labels = fieldOf(view, "labels");
  const files = fieldOf(view, "files");
  return {
    body,
    base: typeof base === "string" ? base : "",
    labels: (Array.isArray(labels) ? labels : []).flatMap((label: unknown) => {
      const name = fieldOf(label, "name");
      return typeof name === "string" ? [name] : [];
    }),
    paths: (Array.isArray(files) ? files : []).flatMap((file: unknown) => {
      const path = fieldOf(file, "path");
      return typeof path === "string" ? [path] : [];
    }),
  };
}

function profileFor(
  pr: number,
  labels: readonly string[],
  body: string,
  change: Change,
): Profile | AuditFinding {
  try {
    return profileOf(labels, body, change);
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

export async function judgeEvidence(
  runner: Runner,
  input: JudgeEvidenceInput,
): Promise<AuditFinding[]> {
  const { body, base, labels, paths } = await readView(runner, input);
  const audits = await evidenceAudits(runner, {
    ...input,
    body,
    ...(input.carryOn === true ? { carry: { base } } : {}),
  });
  const section = sectionIn(body);
  if (section === undefined) {
    return audits;
  }
  const change = await changeOf(runner, input, paths);
  const profile = profileFor(input.pr, labels, body, change);
  const unproven =
    input.valid === true ? unprovenFindings(input.pr, section) : [];
  return "item" in profile
    ? [...audits, profile, ...unproven]
    : [...audits, ...profileFindings(input.pr, profile, section), ...unproven];
}
