import { beforeEach, describe, expect, it, vi } from "vitest";
import { contextWith } from "./command-support.js";
import { trustedBodiesPort } from "./decision-answer-decide.js";
import {
  trustedIssueComments,
  type MarkerComment,
} from "./marker-author-reads.js";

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
const TRUST = { owner: "corekraft-owner" };

function comment(body: string): MarkerComment {
  return {
    body,
    createdAt: "2026-12-01T00:00:00Z",
    id: 1,
    url: "https://github.com/corekraft/kore/issues/41#issuecomment-1",
    login: "corekraft-owner",
    author: { login: "corekraft-owner", type: "User" },
  };
}

function context() {
  return contextWith({ runner: { run: vi.fn() }, env: { KORE_ROLE: "lead" } });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("trustedBodiesPort with marker-known-authors off", () => {
  it("gives no port, so the reject path reads a dependent's comments from its issue view", () => {
    expect(trustedBodiesPort(context(), REPO, undefined)).toBeUndefined();
    expect(trustedIssueComments).not.toHaveBeenCalled();
  });
});

describe("trustedBodiesPort with marker-known-authors on", () => {
  it("reads the dependent through the trusted REST read and keeps only the bodies it returns", async () => {
    const ctx = context();
    vi.mocked(trustedIssueComments).mockResolvedValue({
      value: [comment("a notice"), comment("another")],
    });
    const port = trustedBodiesPort(ctx, REPO, TRUST);

    await expect(port?.(41)).resolves.toEqual({
      value: ["a notice", "another"],
    });
    expect(trustedIssueComments).toHaveBeenCalledWith(ctx, REPO, 41, TRUST);
  });

  it("passes the trusted read's error through, so the reject refuses before it closes", async () => {
    vi.mocked(trustedIssueComments).mockResolvedValue({
      error: "the comments carry no author field",
    });
    const port = trustedBodiesPort(context(), REPO, TRUST);

    await expect(port?.(41)).resolves.toEqual({
      error: "the comments carry no author field",
    });
  });
});
