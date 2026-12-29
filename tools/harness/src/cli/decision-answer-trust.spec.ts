import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decideAnswer,
  parseBrief,
  twoWayOf,
  type AnswerAction,
} from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import type { IssueInput } from "../plan/index.js";
import { contextWith } from "./command-support.js";
import { answerFlagsOf, decideOne } from "./decision-answer-decide.js";
import {
  trustedIssueComments,
  type MarkerComment,
} from "./marker-author-reads.js";
import { markerTrustOf } from "./poll-helpers.js";

vi.mock("../decision/index.js", () => ({
  decideAnswer: vi.fn(),
  decisionBriefDedupeOn: vi.fn(),
  decisionCharterMatcherOn: vi.fn(),
  decisionFreeTextReadbackOn: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
  decisionUnreadableVerdictOn: vi.fn(),
  markerAuthorsOn: vi.fn(),
  parseBrief: vi.fn(),
  twoWayOf: vi.fn(),
}));
vi.mock("../ledger/index.js", () => ({ ghJson: vi.fn() }));
vi.mock("./decision-carry.js", () => ({ carriedOfPort: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./marker-author-reads.js", () => ({
  trustedIssueComments: vi.fn(),
}));
vi.mock("./poll-helpers.js", () => ({ markerTrustOf: vi.fn() }));

const REPO = "corekraft/kore";
const OWNER = "corekraft-owner";
const SCOPE = { repo: REPO, owner: OWNER };
const TRUST = { owner: OWNER };
const DECISION: IssueInput = {
  number: 12,
  state: "open",
  labels: ["shape:decision"],
  body: "a brief",
  blockedBy: [],
};
const ACTION: AnswerAction = { outcome: "none", reason: "no owner reply" };

function comment(
  body: string,
  login: string,
  type: string | null,
): MarkerComment {
  return {
    body,
    createdAt: "2026-12-01T00:00:00Z",
    id: 1,
    url: "https://github.com/corekraft/kore/issues/12#issuecomment-1",
    login,
    author: type === null ? null : { login, type },
  };
}

const OWNER_REPLY = comment("owner reply", OWNER, "User");
const WRITER_OUTCOME = comment("writer outcome", "kore-writer[bot]", "Bot");
const AUTHORED = [
  OWNER_REPLY,
  WRITER_OUTCOME,
  comment("bare slug", "kore-writer", "Bot"),
  comment("lookalike", "corekraft-owner2", "User"),
  comment("gone", "", null),
];

function context() {
  return contextWith({ runner: { run: vi.fn() }, env: { KORE_ROLE: "lead" } });
}

function decide(flags: { trust: typeof TRUST | undefined }) {
  return decideOne(context(), SCOPE, [DECISION], DECISION, {
    twoWayOn: true,
    readingOn: false,
    ...flags,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseBrief).mockReturnValue({ missing: [] });
  vi.mocked(twoWayOf).mockReturnValue(false);
  vi.mocked(decideAnswer).mockReturnValue(ACTION);
  vi.mocked(trustedIssueComments).mockResolvedValue({ value: [] });
});

describe("decideOne with marker-known-authors on", () => {
  it("reads the comments through the trusted REST read, not gh issue view", async () => {
    vi.mocked(trustedIssueComments).mockResolvedValue({
      value: AUTHORED.slice(0, 2),
    });

    await decide({ trust: TRUST });

    expect(trustedIssueComments).toHaveBeenCalledWith(
      expect.anything(),
      REPO,
      12,
      TRUST,
    );
    expect(ghJson).not.toHaveBeenCalled();
  });

  it("hands decideAnswer only the comments the trusted read keeps", async () => {
    vi.mocked(trustedIssueComments).mockResolvedValue({
      value: [OWNER_REPLY, WRITER_OUTCOME],
    });

    await decide({ trust: TRUST });

    expect(decideAnswer).toHaveBeenCalledWith(
      expect.objectContaining({
        comments: [
          { body: "owner reply", at: "2026-12-01T00:00:00Z", login: OWNER },
          {
            body: "writer outcome",
            at: "2026-12-01T00:00:00Z",
            login: "kore-writer[bot]",
          },
        ],
      }),
    );
  });

  it("gives twoWayOf only the bodies the trusted read keeps", async () => {
    vi.mocked(trustedIssueComments).mockResolvedValue({
      value: [OWNER_REPLY, WRITER_OUTCOME],
    });

    await decide({ trust: TRUST });

    expect(twoWayOf).toHaveBeenCalledWith(
      expect.objectContaining({
        comments: ["owner reply", "writer outcome"],
      }),
      true,
      undefined,
    );
  });

  it("returns the trusted read's error and decides nothing when authors cannot be read", async () => {
    vi.mocked(trustedIssueComments).mockResolvedValue({
      error: "the comments carry no author field",
    });

    await expect(decide({ trust: TRUST })).resolves.toEqual({
      error: "the comments carry no author field",
    });
    expect(decideAnswer).not.toHaveBeenCalled();
  });
});

describe("decideOne with marker-known-authors off", () => {
  it("reads through gh issue view and never through the trusted read", async () => {
    vi.mocked(ghJson).mockResolvedValue({
      comments: [
        {
          body: "anyone",
          createdAt: "2026-12-01T00:00:00Z",
          author: { login: "someone" },
        },
      ],
    });

    await decide({ trust: undefined });

    expect(trustedIssueComments).not.toHaveBeenCalled();
    expect(decideAnswer).toHaveBeenCalledWith(
      expect.objectContaining({
        comments: [
          { body: "anyone", at: "2026-12-01T00:00:00Z", login: "someone" },
        ],
      }),
    );
  });
});

describe("answerFlagsOf with marker-known-authors", () => {
  it("gives the trust the flag reads, so decideOne filters the comments", async () => {
    vi.mocked(markerTrustOf).mockResolvedValue({ value: TRUST });

    await expect(
      answerFlagsOf(contextWith({ fs: {}, root: () => Promise.resolve("/r") })),
    ).resolves.toMatchObject({ trust: TRUST });
  });

  it("returns the trust read's error", async () => {
    vi.mocked(markerTrustOf).mockResolvedValue({ error: "no ownerLogin" });

    await expect(
      answerFlagsOf(contextWith({ fs: {}, root: () => Promise.resolve("/r") })),
    ).resolves.toEqual({ error: "no ownerLogin" });
  });
});
