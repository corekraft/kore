import type { Check } from "./checks.js";
import type { Api } from "./manifest-source.js";

export const LIVE_RUN_UNVERIFIED =
  "live run on an empty target: the precheck reads the link, the pull request and the head commit, not whether the run passed";

const LINK_PATTERN =
  /^https:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/pull\/(\d+)#issuecomment-(\d+)$/;

const NO_LINK_DETAIL =
  "The PR has a `No flag:` line and no `Live run:` line. Add `Live run: <URL of a comment on this pull request>`.";
const NOT_A_COMMENT_DETAIL =
  "The `Live run:` line is not a link to a pull request comment.";
const OTHER_PULL_REQUEST_DETAIL =
  "The `Live run:` link names a different pull request. Link a comment on this pull request.";
const UNREADABLE_DETAIL =
  "The precheck cannot read the `Live run:` comment. Check `gh auth status`, then run it again.";

function noHeadDetail(head: string): string {
  return `The \`Live run:\` comment does not name the head commit ${head}. Run the live run again at the head and record a new comment.`;
}

function issueUrlOf(comment: object): unknown {
  return "issue_url" in comment ? comment.issue_url : undefined;
}

function bodyOf(comment: object): unknown {
  return "body" in comment ? comment.body : undefined;
}

async function readComment(
  api: Api,
  repo: string,
  id: string,
): Promise<object | undefined> {
  try {
    const parsed: unknown = JSON.parse(
      await api(["api", `repos/${repo}/issues/comments/${id}`]),
    );
    return typeof parsed === "object" && parsed !== null ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export async function liveRunCheck(input: {
  api: Api;
  repo: string;
  pr: number;
  head: string;
  link: string | undefined;
}): Promise<Check> {
  const { api, repo, pr, head, link } = input;
  if (link === undefined) {
    return { result: "fail", detail: NO_LINK_DETAIL };
  }
  const match = LINK_PATTERN.exec(link);
  if (match === null) {
    return { result: "fail", detail: NOT_A_COMMENT_DETAIL };
  }
  const [, linkRepo = "", linkPr = "", id = ""] = match;
  if (linkRepo !== repo || Number(linkPr) !== pr) {
    return { result: "fail", detail: OTHER_PULL_REQUEST_DETAIL };
  }
  const comment = await readComment(api, repo, id);
  if (comment === undefined) {
    return { result: "fail", detail: UNREADABLE_DETAIL };
  }
  const issueUrl = issueUrlOf(comment);
  if (
    typeof issueUrl !== "string" ||
    !issueUrl.endsWith(`/repos/${repo}/issues/${pr}`)
  ) {
    return { result: "fail", detail: OTHER_PULL_REQUEST_DETAIL };
  }
  const body = bodyOf(comment);
  if (head === "" || typeof body !== "string" || !body.includes(head)) {
    return { result: "fail", detail: noHeadDetail(head) };
  }
  return { result: "pass", detail: link };
}

export async function withLiveRun<
  T extends { pr: number; head?: string; ok: boolean; unverified?: string[] },
>(
  api: Api,
  repo: string,
  declaration: { noFlag?: string; liveRun?: string },
  report: T,
): Promise<T & { liveRun?: Check }> {
  if (declaration.noFlag === undefined) {
    return report;
  }
  const liveRun = await liveRunCheck({
    api,
    repo,
    pr: report.pr,
    head: report.head ?? "",
    link: declaration.liveRun,
  });
  return {
    ...report,
    liveRun,
    ok: report.ok && liveRun.result === "pass",
    unverified: [...(report.unverified ?? []), LIVE_RUN_UNVERIFIED],
  };
}
