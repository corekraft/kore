import { afterEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "./errors.js";
import { liveRunCheck } from "./live-run-check.js";

const REPO = "corekraft/kore";
const PR = 4300;
const HEAD = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
const COMMENT_ID = 9001;
const LINK = `https://github.com/${REPO}/pull/${PR}#issuecomment-${COMMENT_ID}`;
const NO_LINK =
  "The PR has a `No flag:` line and no `Live run:` line. Add `Live run: <URL of a comment on this pull request>`.";
const NOT_A_COMMENT = `The \`Live run:\` line is not a link to a pull request comment. Write \`Live run: https://github.com/<owner>/<repo>/pull/<n>#issuecomment-<id>\`, linking a comment on this pull request.`;
const OTHER_PR = `The \`Live run:\` link names a different pull request. Link a comment on this pull request.`;
const UNREADABLE = `The precheck cannot read the \`Live run:\` comment. Check \`gh auth status\`, then run it again. If the read still fails, check that the \`Live run:\` link names a comment that still exists on this pull request.`;
const NO_HEAD = `The report names no head commit, so no \`Live run:\` comment can name it. Run the precheck again at a head commit.`;
const GREEN = `Live run passed.\nhead ${HEAD}\n`;

function commentOn(
  body: string,
  issueUrl: string = `https://api.github.com/repos/${REPO}/issues/${PR}`,
) {
  return { id: COMMENT_ID, issue_url: issueUrl, body };
}

function apiReturning(comment: unknown) {
  return vi.fn(async (_args: readonly string[]) => JSON.stringify(comment));
}

function check(
  api: ReturnType<typeof apiReturning>,
  overrides: { link?: string | undefined; head?: string } = {},
) {
  return liveRunCheck({
    api,
    repo: REPO,
    pr: PR,
    head: overrides.head ?? HEAD,
    link: "link" in overrides ? overrides.link : LINK,
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("liveRunCheck refuses a no-flag pull request without a live run link", () => {
  it("refuses a missing link and names the line to add", async () => {
    const api = apiReturning(commentOn(GREEN));
    expect(await check(api, { link: undefined })).toEqual({
      result: "fail",
      detail: NO_LINK,
    });
    expect(api).not.toHaveBeenCalled();
  });

  it("refuses a link that is not a pull request comment URL, and gives the expected form", async () => {
    const api = apiReturning(commentOn(GREEN));
    expect(
      await check(api, { link: `https://github.com/${REPO}/issues/1` }),
    ).toEqual({ result: "fail", detail: NOT_A_COMMENT });
    expect(api).not.toHaveBeenCalled();
  });
});

describe("liveRunCheck refuses a live run comment of another pull request", () => {
  it("refuses a link whose repository is not this one", async () => {
    const api = apiReturning(commentOn(GREEN));
    const link = `https://github.com/someone/fork/pull/${PR}#issuecomment-${COMMENT_ID}`;
    expect(await check(api, { link })).toEqual({
      result: "fail",
      detail: OTHER_PR,
    });
    expect(api).not.toHaveBeenCalled();
  });

  it("refuses a link whose pull request number is not this one", async () => {
    const api = apiReturning(commentOn(GREEN));
    const link = `https://github.com/${REPO}/pull/${PR + 1}#issuecomment-${COMMENT_ID}`;
    expect(await check(api, { link })).toEqual({
      result: "fail",
      detail: OTHER_PR,
    });
    expect(api).not.toHaveBeenCalled();
  });

  it("refuses a comment whose issue_url points at another pull request", async () => {
    const api = apiReturning(
      commentOn(GREEN, `https://api.github.com/repos/${REPO}/issues/${PR + 1}`),
    );
    expect(await check(api)).toEqual({ result: "fail", detail: OTHER_PR });
  });

  it("refuses a comment with no issue_url", async () => {
    const api = apiReturning({ id: COMMENT_ID, body: GREEN });
    expect(await check(api)).toEqual({ result: "fail", detail: OTHER_PR });
  });
});

describe("liveRunCheck refuses a live run comment it cannot read", () => {
  it("adds the caught error's message as the cause when the read is rejected", async () => {
    const api = vi.fn(async () => {
      throw new JudgeError("gh api failed for PR: HTTP 404 Not Found");
    });
    expect(await check(api)).toEqual({
      result: "fail",
      detail: `${UNREADABLE} Cause: gh api failed for PR: HTTP 404 Not Found`,
    });
  });

  it("rethrows a read error that is not a judge error", async () => {
    const api = vi.fn(async () => {
      throw new TypeError("programming error");
    });
    await expect(check(api)).rejects.toThrow("programming error");
  });

  it("adds the parse error's message as the cause when the read is not JSON", async () => {
    const api = vi.fn(async () => "<html>not json</html>");
    const result = await check(api);
    expect(result.result).toBe("fail");
    expect(result.detail?.startsWith(`${UNREADABLE} Cause: `)).toBe(true);
  });

  it("rethrows a parse error that is not a SyntaxError", async () => {
    vi.spyOn(JSON, "parse").mockImplementationOnce(() => {
      throw new RangeError("out of range");
    });
    await expect(check(apiReturning(commentOn(GREEN)))).rejects.toThrow(
      "out of range",
    );
  });

  it("reads the comment through the repository's comment endpoint", async () => {
    const api = apiReturning(commentOn(GREEN));
    await check(api);
    expect(api).toHaveBeenCalledWith([
      "api",
      `repos/${REPO}/issues/comments/${COMMENT_ID}`,
    ]);
  });
});

describe("liveRunCheck refuses a live run comment that does not name the head", () => {
  it("refuses a comment whose body lacks the full head commit", async () => {
    const api = apiReturning(commentOn("Live run passed on an older head."));
    expect(await check(api)).toEqual({
      result: "fail",
      detail: `The \`Live run:\` comment does not name the head commit ${HEAD}. Run the live run again at the head and record a new comment.`,
    });
  });

  it("refuses a comment that names only a short prefix of the head", async () => {
    const api = apiReturning(commentOn(`head ${HEAD.slice(0, 7)}`));
    expect((await check(api)).result).toBe("fail");
  });

  it("refuses an empty head with its own message, not the message for a wrong head", async () => {
    const api = apiReturning(commentOn(GREEN));
    expect(await check(api, { head: "" })).toEqual({
      result: "fail",
      detail: NO_HEAD,
    });
  });
});

describe("liveRunCheck passes a live run comment on this pull request at this head", () => {
  it("passes with the link as the detail", async () => {
    expect(await check(apiReturning(commentOn(GREEN)))).toEqual({
      result: "pass",
      detail: LINK,
    });
  });
});
