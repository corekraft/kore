import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { json, pages, type Raw } from "./github-gh.js";
import {
  decisionOverturnEvents,
  defaultedAt,
} from "./github-decision-overturns.js";
import { fromOverturns } from "./github-overturns.js";
import type { EventInput } from "./schema.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
// The poll's same-domain helpers with behaviour are mocked (ADR 0098); the sender reader is another domain's.
vi.mock("./github-gh.js", () => ({
  asRecord: (value: unknown) =>
    typeof value === "object" && value !== null ? value : {},
  when: (value: unknown) => (typeof value === "string" ? value : undefined),
  pages: vi.fn(),
  json: vi.fn(),
}));
vi.mock("./github-decision-overturns.js", () => ({
  defaultedAt: vi.fn(),
  decisionOverturnEvents: vi.fn(),
}));
vi.mock("./github-owner-actions.js", () => ({
  APPROVED_MARKER: "<!-- harness:auto-approved -->",
  REFUSED_MARKER: "<!-- harness:left-for-person -->",
}));
vi.mock("../sender/index.js", () => ({ readSender: vi.fn() }));
vi.mock("./github-verdicts.js", () => ({
  verdictEvents: vi.fn(() => []),
}));

const OWNER = "junners";
const REPO = "corekraft/kore";
const ISSUE = 2265;
const DEFAULTED_AT = "2026-11-16T09:00:00Z";

/** The issue's comments as GitHub lists them: one default comment, which closed the decision. */
const COMMENTS: Raw[] = [
  {
    id: 1,
    body: "sender: the main session (decision default)\nDefaulted: option A.",
    created_at: DEFAULTED_AT,
    user: { login: "harness-bot" },
  },
];
const EVENTS: Raw[] = [
  {
    id: 9,
    event: "reopened",
    created_at: "2026-11-16T10:00:00Z",
    actor: { login: OWNER },
  },
];
const EDITS: Raw[] = [
  { editedAt: "2026-11-16T11:00:00Z", editor: { login: OWNER } },
];
const OVERTURN: EventInput = {
  id: "github:decision.overturned:event:9",
  source: "github",
  kind: "decision.overturned",
  occurredAt: "2026-11-16T10:00:00Z",
  number: ISSUE,
};

/** The issue's comments for the comments path, its timeline events for the events path. */
function listings(_runner: Runner, path: string): Promise<Raw[]> {
  return Promise.resolve(path.endsWith("/comments") ? COMMENTS : EVENTS);
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("fromOverturns: the decision.overturned events of a decision the default closed", () => {
  it("reads the issue's timeline events and body edits, and returns the overturns the reader records", async () => {
    vi.mocked(pages).mockImplementation(listings);
    vi.mocked(json).mockResolvedValue({
      data: {
        repository: {
          issue: { userContentEdits: { totalCount: 1, nodes: EDITS } },
        },
      },
    });
    vi.mocked(defaultedAt).mockReturnValue(DEFAULTED_AT);
    vi.mocked(decisionOverturnEvents).mockReturnValue([OVERTURN]);

    const events = await fromOverturns({} as Runner, REPO, OWNER, [ISSUE]);

    expect(pages).toHaveBeenCalledWith(
      {},
      "api issues/2265/events",
      "repos/corekraft/kore/issues/2265/events",
    );
    expect(decisionOverturnEvents).toHaveBeenCalledWith(
      ISSUE,
      { comments: COMMENTS, events: EVENTS, edits: EDITS },
      OWNER,
    );
    expect(events).toEqual({ events: [OVERTURN] });
  });

  it("reads no timeline events or body edits for a decision no default closed", async () => {
    vi.mocked(pages).mockResolvedValue(COMMENTS);
    vi.mocked(defaultedAt).mockReturnValue(undefined);

    const events = await fromOverturns({} as Runner, REPO, OWNER, [ISSUE]);

    expect(pages).toHaveBeenCalledTimes(1);
    expect(json).not.toHaveBeenCalled();
    expect(decisionOverturnEvents).not.toHaveBeenCalled();
    expect(events).toEqual({ events: [] });
  });

  it("returns the message of a body-edit read that failed, so the poll fails with its cause", async () => {
    vi.mocked(pages).mockImplementation(listings);
    vi.mocked(defaultedAt).mockReturnValue(DEFAULTED_AT);
    vi.mocked(json).mockResolvedValue("gh api graphql failed: boom");

    const events = await fromOverturns({} as Runner, REPO, OWNER, [ISSUE]);

    expect(events).toBe("gh api graphql failed: boom");
  });
});
