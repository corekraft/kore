import {
  type ExpandCheck,
  type ExpandComment,
  type ExpandFacts,
  expandStepCheck,
} from "./expand-step-check.js";
import type { Api } from "./manifest-source.js";
import { parseExpandPr } from "./parse-expand-pr.js";
import { parseIssueComments } from "./parse-issue-comments.js";
import { parsePrComments } from "./pr-comments.js";
import { type JudgeTrust, trustedPrComments } from "./trusted-comments.js";

const ISSUE = /^#?(\d+)$/;

export interface ExpandRead extends Omit<ExpandFacts, "mergedAt" | "comments"> {
  repo: string;
  trust: JudgeTrust;
}

async function commentsOf(
  api: Api,
  rest: Api,
  read: ExpandRead,
  issue: string,
): Promise<ExpandComment[] | undefined> {
  if (read.trust === undefined) {
    return parseIssueComments(
      await api(["issue", "view", issue, "--json", "comments"]),
    );
  }
  const rows = parsePrComments(
    await rest([
      "api",
      `repos/${read.repo}/issues/${issue}/comments`,
      "--paginate",
      "--slurp",
    ]),
  );
  return rows === undefined
    ? undefined
    : trustedPrComments(rows, read.trust).map((c) => ({
        body: c.body,
        author: c.author ?? "",
        createdAt: c.createdAt,
      }));
}

export async function readExpandStep(
  api: Api,
  read: ExpandRead,
  rest: Api,
): Promise<ExpandCheck> {
  const { pr, expandPr, idea, headCommittedAt, reviewers } = read;
  const merged = parseExpandPr(
    await api(["pr", "view", String(expandPr), "--json", "mergedAt"]),
  );
  if (merged === undefined) {
    return {
      result: "missing",
      detail: `gh returned unreadable output for expand step #${expandPr}`,
    };
  }
  const issue = ISSUE.exec(idea ?? "")?.[1];
  let comments: ExpandComment[] = [];
  if (issue !== undefined) {
    const parsed = await commentsOf(api, rest, read, issue);
    if (parsed === undefined) {
      return {
        result: "missing",
        detail: `gh returned unreadable comments for issue #${issue}`,
      };
    }
    comments = parsed;
  }
  return expandStepCheck({
    pr,
    expandPr,
    mergedAt: merged.mergedAt,
    headCommittedAt,
    idea,
    comments,
    reviewers,
  });
}
