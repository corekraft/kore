import type { Check } from "./checks.js";
import { JudgeError } from "./errors.js";
import type { Api } from "./manifest-source.js";

const LINK_PATTERN =
  /^https:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/pull\/(\d+)#issuecomment-(\d+)$/;

const NO_LINK_DETAIL =
  "The PR has a `No flag:` line and no `Live run:` line. Add `Live run: <URL of a comment on this pull request>`.";
const NOT_A_COMMENT_DETAIL =
  "The `Live run:` line is not a link to a pull request comment. Write `Live run: https://github.com/<owner>/<repo>/pull/<n>#issuecomment-<id>`, linking a comment on this pull request.";
const OTHER_PULL_REQUEST_DETAIL =
  "The `Live run:` link names a different pull request. Link a comment on this pull request.";
const UNREADABLE_DETAIL =
  "The precheck cannot read the `Live run:` comment. Check `gh auth status`, then run it again. If the read still fails, check that the `Live run:` link names a comment that still exists on this pull request.";
const NO_HEAD_DETAIL =
  "The report names no head commit, so no `Live run:` comment can name it. Run the precheck again at a head commit.";

function noHeadCommitDetail(head: string): string {
  return `The \`Live run:\` comment does not name the head commit ${head}. Run the live run again at the head and record a new comment.`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function issueUrlOf(comment: object): unknown {
  return "issue_url" in comment ? comment.issue_url : undefined;
}

function bodyOf(comment: object): unknown {
  return "body" in comment ? comment.body : undefined;
}

type CommentRead = { comment: object } | { cause: string };

async function readComment(
  api: Api,
  repo: string,
  id: string,
): Promise<CommentRead> {
  let text: string;
  try {
    text = await api(["api", `repos/${repo}/issues/comments/${id}`]);
  } catch (error) {
    if (error instanceof JudgeError) {
      return { cause: messageOf(error) };
    }
    throw error;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null) {
      return { comment: parsed };
    }
    return { cause: "the comment is not a JSON object" };
  } catch (error) {
    if (error instanceof SyntaxError) {
      return { cause: messageOf(error) };
    }
    throw error;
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
  const read = await readComment(api, repo, id);
  if (!("comment" in read)) {
    return {
      result: "fail",
      detail: `${UNREADABLE_DETAIL} Cause: ${read.cause}`,
    };
  }
  const issueUrl = issueUrlOf(read.comment);
  if (
    typeof issueUrl !== "string" ||
    !issueUrl.endsWith(`/repos/${repo}/issues/${pr}`)
  ) {
    return { result: "fail", detail: OTHER_PULL_REQUEST_DETAIL };
  }
  if (head === "") {
    return { result: "fail", detail: NO_HEAD_DETAIL };
  }
  const body = bodyOf(read.comment);
  if (typeof body !== "string" || !body.includes(head)) {
    return { result: "fail", detail: noHeadCommitDetail(head) };
  }
  return { result: "pass", detail: link };
}
