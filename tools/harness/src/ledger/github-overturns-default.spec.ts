import { describe, expect, it, vi, beforeEach } from "vitest";
import { readSender, type Sender } from "../sender/index.js";
import { DEFAULT_DECISION, overturnEvents } from "./github-overturns.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./github-gh.js", () => ({
  asRecord: (value: unknown) =>
    typeof value === "object" && value !== null ? value : {},
  when: (value: unknown) => (typeof value === "string" ? value : undefined),
  pages: vi.fn(),
}));
vi.mock("./github-owner-actions.js", () => ({
  APPROVED_MARKER: "<!-- harness:auto-approved -->",
  REFUSED_MARKER: "<!-- harness:left-for-person -->",
}));
vi.mock("./github-decision-overturns.js", () => ({
  defaultedAt: vi.fn(),
  decisionOverturnEvents: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({ readSender: vi.fn() }));
vi.mock("./github-verdicts.js", () => ({
  verdictEvents: vi.fn(() => []),
}));

const OWNER = "junners";
const ISSUE = 2189;

/** A decision default posted by the main session, which has no role: its sender line names no session. */
const DEFAULT_MAIN = "default body from the main session";
/** A decision default posted by a writer session, which has a role and a name. */
const DEFAULT_WRITER = "default body from a writer session";
/** A decision the advisor made: a sender line of another command. */
const ADVISOR = "advisor decision body";
const PLAIN = "plain owner reply";

const SENDERS = new Map<string, Sender>([
  [DEFAULT_MAIN, { command: "decision default" }],
  [
    DEFAULT_WRITER,
    {
      command: "decision default",
      session: { role: "writer", name: "fix-2189" },
    },
  ],
  [
    ADVISOR,
    {
      command: "decision make",
      session: { role: "advisor", name: "advisor-2189" },
    },
  ],
]);

/** One issue comment as GitHub lists it: an id, a body, a time and a login. */
function comment(id: number, body: string, at: string, login = OWNER) {
  return {
    id,
    body,
    created_at: at,
    user: { login },
  } as Record<string, unknown>;
}

beforeEach(() => {
  vi.mocked(readSender).mockImplementation((body) => SENDERS.get(body));
});

describe("overturnEvents: the owner's reply to a decision default", () => {
  it("records the owner's reply after a default posted by a session with a role, so the default's role does not hide it", () => {
    const events = overturnEvents(
      ISSUE,
      [
        comment(1, DEFAULT_WRITER, "2026-11-16T10:00:00Z", "harness-bot"),
        comment(2, PLAIN, "2026-11-16T11:00:00Z"),
      ],
      OWNER,
      DEFAULT_DECISION,
    );

    expect(events).toEqual([
      {
        id: "github:advisor.overturned:2",
        source: "github",
        kind: "advisor.overturned",
        occurredAt: "2026-11-16T11:00:00Z",
        number: 2189,
        idea: "#2189",
      },
    ]);
  });

  it("records the owner's reply after a default posted by the main session, which has no role", () => {
    const events = overturnEvents(
      ISSUE,
      [
        comment(1, DEFAULT_MAIN, "2026-11-16T10:00:00Z", "harness-bot"),
        comment(2, PLAIN, "2026-11-16T11:00:00Z"),
      ],
      OWNER,
      DEFAULT_DECISION,
    );

    expect(events).toEqual([
      {
        id: "github:advisor.overturned:2",
        source: "github",
        kind: "advisor.overturned",
        occurredAt: "2026-11-16T11:00:00Z",
        number: 2189,
        idea: "#2189",
      },
    ]);
  });

  it("ignores an advisor decision, which is not a decision default even though both are decisions", () => {
    const events = overturnEvents(
      ISSUE,
      [
        comment(1, ADVISOR, "2026-11-16T10:00:00Z", "harness-bot"),
        comment(2, PLAIN, "2026-11-16T11:00:00Z"),
      ],
      OWNER,
      DEFAULT_DECISION,
    );

    expect(events).toEqual([]);
  });
});
