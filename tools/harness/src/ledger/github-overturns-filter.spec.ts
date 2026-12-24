import { describe, expect, it, vi } from "vitest";
import { PAGE } from "./github-gh.js";
import type { CommentFilter } from "./github-owner-actions.js";
import { KEEP } from "./github-owner-actions-support.js";
import { fromOverturns } from "./github-overturns.js";
import { FakeRunner } from "../testing/index.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

const REPO = "corekraft/kore";
const OWNER = "junners";
const ISSUE = 7;
const COMMENTS = `repos/${REPO}/issues/${ISSUE}/comments?per_page=${PAGE}&page=1`;

const VERDICT = `sender: advisor issue-7-verdicts (decision make)
Decision (evidence-verdict)

Question: Was the evidence.would-refuse on PR #2397 at head 995ea18e (evidence-missing) real or false?

Decision: FALSE: the Evidence section was complete.`;

const DECISION = "sender: advisor issue-7-decision (decision make)\n\nDecided.";

const comment = (id: number, body: string, login: string, at: string) => ({
  id,
  body,
  created_at: at,
  user: { login, type: "User" },
});

const verdict = comment(1, VERDICT, "someone", "2026-01-02T03:00:00Z");
const decision = comment(2, DECISION, "someone", "2026-01-02T03:00:00Z");
const reply = comment(3, "reopen it", OWNER, "2026-01-02T04:00:00Z");

const onlyOwner: CommentFilter = (comments) =>
  comments.filter((c) => (c["user"] as { login: string }).login === OWNER);

function runnerWith(comments: unknown[]): FakeRunner {
  return new FakeRunner([
    {
      match: (_command, args) => args[1] === COMMENTS,
      result: { stdout: JSON.stringify(comments) },
    },
  ]);
}

describe("fromOverturns: only the comments that the filter keeps are recorded", () => {
  it("records no verdict that the filter drops, and the verdict when the filter keeps it", async () => {
    const runner = runnerWith([verdict]);

    expect(
      await fromOverturns(
        { runner, repo: REPO, owner: OWNER, keep: onlyOwner },
        [ISSUE],
      ),
    ).toEqual({ events: [] });
    expect(
      await fromOverturns({ runner, repo: REPO, owner: OWNER, keep: KEEP }, [
        ISSUE,
      ]),
    ).toEqual({
      events: [expect.objectContaining({ id: "github:evidence.verdict:1" })],
    });
  });

  it("records no overturn when the filter drops the decision that opened it", async () => {
    const runner = runnerWith([decision, reply]);

    expect(
      await fromOverturns(
        { runner, repo: REPO, owner: OWNER, keep: onlyOwner },
        [ISSUE],
      ),
    ).toEqual({ events: [] });
    expect(
      await fromOverturns({ runner, repo: REPO, owner: OWNER, keep: KEEP }, [
        ISSUE,
      ]),
    ).toEqual({
      events: [expect.objectContaining({ id: "github:advisor.overturned:3" })],
    });
  });

  it("hands the filter the comments of the issue, named as its comments", async () => {
    const keep = vi.fn(KEEP);
    const comments = [verdict];

    await fromOverturns(
      { runner: runnerWith(comments), repo: REPO, owner: OWNER, keep },
      [ISSUE],
    );

    expect(keep).toHaveBeenCalledWith(comments, "the comments on issue #7");
  });

  it("returns the filter's refusal in place of the records", async () => {
    expect(
      await fromOverturns(
        {
          runner: runnerWith([verdict]),
          repo: REPO,
          owner: OWNER,
          keep: () => "refused: no type field",
        },
        [ISSUE],
      ),
    ).toBe("refused: no type field");
  });
});
