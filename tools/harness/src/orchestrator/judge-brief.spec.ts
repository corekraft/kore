import { describe, expect, it, vi } from "vitest";
import { judgeLaunch, judgeReadRule } from "./idea-run.js";
import { ticketJudgeBrief } from "./tick-ticket.js";

vi.mock("./idea-run.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./idea-run.js")>()),
  judgeReadRule: vi.fn(),
}));

const HEAD_RULE =
  "Read each file of the pull request at its head, with `node skills/bin/harness.mjs judge diff 7` or `git show <head>:<path>` (head is the PR's headRefOid), never from a checkout: the main checkout can be behind the head.";

describe("the brief a judge is spawned with", () => {
  it("tells an idea's judge to read each pull request file at its head, never from a checkout", () => {
    vi.mocked(judgeReadRule).mockReturnValue(HEAD_RULE);

    expect(judgeLaunch("0042", 7, 197).brief).toBe(
      `Judge PR #7 for idea 0042 (issue #197): run the precheck, then approve and merge it, or send it back with the reason. ${HEAD_RULE}`,
    );
  });

  it("tells a ticket's judge to read each pull request file at its head, for that pull request", () => {
    vi.mocked(judgeReadRule).mockReturnValue(HEAD_RULE);

    expect(ticketJudgeBrief(7, 1419, "Tick works tickets")).toBe(
      `Judge PR #7 for issue #1419 (Tick works tickets): run the precheck, then approve and merge it, or send it back with the reason. ${HEAD_RULE}`,
    );
    expect(judgeReadRule).toHaveBeenCalledWith(7);
  });
});
