import { describe, expect, it, vi } from "vitest";
import { LIVE_RUN_UNVERIFIED, liveRunCheck, withLiveRun } from "./live-run.js";

const REPO = "corekraft/kore";
const PR = 4300;
const HEAD = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
const COMMENT_ID = 9001;
const LINK = `https://github.com/${REPO}/pull/${PR}#issuecomment-${COMMENT_ID}`;
const OTHER_PR = `The \`Live run:\` link names a different pull request. Link a comment on this pull request.`;
const UNREADABLE =
  "The precheck cannot read the `Live run:` comment. Check `gh auth status`, then run it again.";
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

describe("liveRunCheck refuses a no-flag pull request without a live run link", () => {
  it("refuses a missing link and names the line to add", async () => {
    const api = apiReturning(commentOn(GREEN));
    expect(await check(api, { link: undefined })).toEqual({
      result: "fail",
      detail:
        "The PR has a `No flag:` line and no `Live run:` line. Add `Live run: <URL of a comment on this pull request>`.",
    });
    expect(api).not.toHaveBeenCalled();
  });

  it("refuses a link that is not a pull request comment URL", async () => {
    const api = apiReturning(commentOn(GREEN));
    expect(
      await check(api, { link: `https://github.com/${REPO}/issues/1` }),
    ).toEqual({
      result: "fail",
      detail: "The `Live run:` line is not a link to a pull request comment.",
    });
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
  it("refuses a comment the read rejects, and says how to recover", async () => {
    const api = vi.fn(async () => {
      throw new Error("gh: Not Found (HTTP 404)");
    });
    expect(await check(api)).toEqual({ result: "fail", detail: UNREADABLE });
  });

  it("refuses a read that returns text which is not JSON", async () => {
    const api = vi.fn(async () => "<html>not json</html>");
    expect(await check(api)).toEqual({ result: "fail", detail: UNREADABLE });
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

  it("refuses to pass when the report names no head", async () => {
    const api = apiReturning(commentOn(GREEN));
    expect((await check(api, { head: "" })).result).toBe("fail");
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

describe("withLiveRun leaves a report alone when it has no no-flag declaration", () => {
  it("returns the same report with no read and no live run check", async () => {
    const api = apiReturning(commentOn(GREEN));
    const report = { pr: PR, head: HEAD, ok: true, unverified: ["scan"] };
    const result = await withLiveRun(api, REPO, { liveRun: LINK }, report);
    expect(result).toBe(report);
    expect(result).not.toHaveProperty("liveRun");
    expect(api).not.toHaveBeenCalled();
  });
});

describe("withLiveRun marks a no-flag report with its live run check", () => {
  const declared = { noFlag: "no flag fits", liveRun: LINK };

  it("passes a no-flag report whose live run comment is valid", async () => {
    const result = await withLiveRun(
      apiReturning(commentOn(GREEN)),
      REPO,
      declared,
      { pr: PR, head: HEAD, ok: true },
    );
    expect(result).toEqual({
      pr: PR,
      head: HEAD,
      ok: true,
      liveRun: { result: "pass", detail: LINK },
      unverified: [LIVE_RUN_UNVERIFIED],
    });
  });

  it("refuses a no-flag report with no live run link, so ok is false", async () => {
    const api = apiReturning(commentOn(GREEN));
    const result = await withLiveRun(
      api,
      REPO,
      { noFlag: "no flag fits" },
      { pr: PR, head: HEAD, ok: true },
    );
    expect(result.ok).toBe(false);
    expect(result.liveRun?.result).toBe("fail");
    expect(api).not.toHaveBeenCalled();
  });

  it("keeps ok false when the report was already not ok, even with a valid live run", async () => {
    const result = await withLiveRun(
      apiReturning(commentOn(GREEN)),
      REPO,
      declared,
      { pr: PR, head: HEAD, ok: false },
    );
    expect(result.ok).toBe(false);
    expect(result.liveRun?.result).toBe("pass");
  });

  it("adds the live run on an empty target to the end of an existing unverified list", async () => {
    const result = await withLiveRun(
      apiReturning(commentOn(GREEN)),
      REPO,
      declared,
      { pr: PR, head: HEAD, ok: true, unverified: ["scan"] },
    );
    expect(result.unverified).toEqual(["scan", LIVE_RUN_UNVERIFIED]);
  });

  it("names the live run on an empty target as unverified", () => {
    expect(LIVE_RUN_UNVERIFIED).toBe(
      "live run on an empty target: the precheck reads the link, the pull request and the head commit, not whether the run passed",
    );
  });
});
