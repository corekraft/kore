const PROOF = /^\s*Expand proof:\s*#(\d+)\b/i;
const ISSUE = /^#?(\d+)$/;

export interface ExpandComment {
  body: string;
  author: string;
  createdAt: string;
}

export interface ExpandCheck {
  result: "pass" | "pending" | "fail" | "missing";
  detail?: string;
}

export interface ExpandFacts {
  pr: number;
  expandPr: number;
  mergedAt: string | undefined;
  headCommittedAt: string | undefined;
  idea: string | undefined;
  comments: ExpandComment[];
  reviewers: readonly string[];
}

export function expandStepCheck(facts: ExpandFacts): ExpandCheck {
  const step = `expand step #${facts.expandPr}`;
  const rerun = `rerun \`harness judge precheck ${facts.pr}\``;
  if (facts.mergedAt === undefined) {
    return {
      result: "pending",
      detail: `${step} is not merged; merge it, then ${rerun}`,
    };
  }
  if (facts.headCommittedAt === undefined) {
    return {
      result: "missing",
      detail: `this PR has no commit to order the expand step against; ${rerun}`,
    };
  }
  if (Date.parse(facts.mergedAt) >= Date.parse(facts.headCommittedAt)) {
    return {
      result: "fail",
      detail: `${step} merged at ${facts.mergedAt}, not before this PR's head commit at ${facts.headCommittedAt}; push a commit to this PR after the expand step merged, then ${rerun}`,
    };
  }
  const issueFix =
    "name the issue that records the expand proof (Idea: <issue number>)";
  const issue = ISSUE.exec(facts.idea ?? "")?.[1];
  if (issue === undefined) {
    return {
      result: "missing",
      detail:
        facts.idea === undefined
          ? `the PR has no Idea line; ${issueFix}`
          : `the Idea line names "${facts.idea}", not an issue number; ${issueFix}`,
    };
  }
  const proven = facts.comments.some(
    (c) =>
      facts.reviewers.includes(c.author) &&
      c.body
        .split("\n")
        .some((line) => PROOF.exec(line)?.[1] === String(facts.expandPr)),
  );
  return proven
    ? { result: "pass" }
    : {
        result: "missing",
        detail: `no "Expand proof: #${facts.expandPr}" comment from ${facts.reviewers.join(" or ")} on issue #${issue}; the owner records it there once the expand outcome is recorded, then ${rerun}`,
      };
}
