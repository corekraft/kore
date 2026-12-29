import { beforeEach, describe, expect, it, vi } from "vitest";
import { decideAnswer, parseBrief, twoWayOf } from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import type { IssueInput } from "../plan/index.js";
import { contextWith } from "./command-support.js";
import { decideOne } from "./decision-answer-decide.js";

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("./decision-carry.js", () => ({ carriedOfPort: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));

const REPO = "corekraft/kore";
const OWNER = "corekraft-owner";
const DECISION: IssueInput = {
  number: 12,
  state: "open",
  labels: ["shape:decision"],
  body: "a brief",
  blockedBy: [],
};
const FLAGS = { twoWayOn: false, readingOn: false, trust: undefined };

function context() {
  return contextWith({ runner: { run: vi.fn() }, env: { KORE_ROLE: "lead" } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseBrief).mockReturnValue({ missing: [] });
  vi.mocked(twoWayOf).mockReturnValue(false);
  vi.mocked(decideAnswer).mockReturnValue({ outcome: "none", reason: "none" });
});

describe("decideOne hands decideAnswer the owner login and each comment's author", () => {
  it("passes each comment with its author login, an absent author as empty, and the owner login", async () => {
    vi.mocked(ghJson).mockResolvedValue({
      comments: [
        {
          body: "approve",
          createdAt: "2026-11-29T10:00:00Z",
          author: { login: OWNER },
        },
        {
          body: "reject",
          createdAt: "2026-11-29T11:00:00Z",
          author: { login: "another-account" },
        },
        { body: "hold", createdAt: "2026-11-29T12:00:00Z" },
      ],
    });

    await decideOne(
      context(),
      { repo: REPO, owner: OWNER },
      [DECISION],
      DECISION,
      FLAGS,
    );

    expect(decideAnswer).toHaveBeenCalledWith(
      expect.objectContaining({
        owner: OWNER,
        comments: [
          { body: "approve", at: "2026-11-29T10:00:00Z", login: OWNER },
          {
            body: "reject",
            at: "2026-11-29T11:00:00Z",
            login: "another-account",
          },
          { body: "hold", at: "2026-11-29T12:00:00Z", login: "" },
        ],
      }),
    );
  });
});
