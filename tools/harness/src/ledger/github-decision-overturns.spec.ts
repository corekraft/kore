import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSender, type Sender } from "../sender/index.js";
import {
  decisionOverturnEvents,
  defaultedAt,
  type DecisionRead,
} from "./github-decision-overturns.js";
import type { Raw } from "./github-gh.js";

// Factories, not automocks: an automock loads the real module, which the unit test is not meant to load.
vi.mock("./github-gh.js", () => ({
  asRecord: (value: unknown) =>
    typeof value === "object" && value !== null ? value : {},
  when: (value: unknown) => (typeof value === "string" ? value : undefined),
}));
vi.mock("../sender/index.js", () => ({ readSender: vi.fn() }));

const OWNER = "junners";
const ISSUE = 2265;

/** The default is taken on the decision's date; the owner's reopen or edit comes after it. */
const DEFAULTED_AT = "2026-12-02T00:00:00Z";
const BEFORE = "2026-12-01T12:00:00Z";
const AFTER = "2026-12-03T10:00:00Z";
const LATER = "2026-12-04T10:00:00Z";
/** A second and ten seconds after a role's comment: the reopen `gh issue reopen --comment` makes lands a second after it. */
const PLUS_ONE_SECOND = "2026-12-03T10:00:01Z";
const PLUS_TEN_SECONDS = "2026-12-03T10:00:10Z";

/** The comment `decision default` posts when it closes a decision: its sender line, then the Defaulted line. */
const DEFAULT_BODY =
  "sender: the main session (decision default)\nDefaulted: option A, the recommendation on silence.";
/** The comment an audit posts: the same command, but it closes nothing, so its line says Would default. */
const AUDIT_BODY =
  "sender: the main session (decision default)\nWould default: option A. Audit only.";
/** A role's comment: a sender line for another command, posted at the instant of an action it tags. */
const ROLE_BODY = "sender: writer fix-2265 (review post)\nthe review";

const SENDERS = new Map<string, Sender>([
  [
    DEFAULT_BODY,
    { command: "decision default", session: { role: "main", name: "main" } },
  ],
  [
    AUDIT_BODY,
    { command: "decision default", session: { role: "main", name: "main" } },
  ],
  [
    ROLE_BODY,
    { command: "review post", session: { role: "writer", name: "fix-2265" } },
  ],
]);

/** A comment on the decision's issue, as GitHub lists it. */
function comment(body: string, at: string): Raw {
  return { id: 1, body, created_at: at, user: { login: OWNER } };
}

/** A reopen listed in the issue's timeline, by `actor`. */
function reopen(actor: string, at: string): Raw {
  return { id: 9, event: "reopened", created_at: at, actor: { login: actor } };
}

/** A body edit, as GraphQL lists the issue's user content edits, by `editor`. */
function edit(editor: string, at: string): Raw {
  return { editedAt: at, editor: { login: editor } };
}

/** Runs the reader over one decision's listings, as the caller reads them. */
function overturnsOf(
  listings: Partial<DecisionRead>,
): ReturnType<typeof decisionOverturnEvents> {
  return decisionOverturnEvents(
    ISSUE,
    { comments: [], events: [], edits: [], ...listings },
    OWNER,
  );
}

const DEFAULTED = [comment(DEFAULT_BODY, DEFAULTED_AT)];

beforeEach(() => {
  vi.mocked(readSender).mockReset();
  vi.mocked(readSender).mockImplementation((body) => SENDERS.get(body));
});

describe("decisionOverturnEvents records the owner's reopen of a defaulted decision", () => {
  it("records one decision.overturned for an owner reopen after the default", () => {
    expect(
      overturnsOf({ comments: DEFAULTED, events: [reopen(OWNER, AFTER)] }),
    ).toEqual([
      {
        id: "github:decision.overturned:event:9",
        source: "github",
        kind: "decision.overturned",
        occurredAt: AFTER,
        number: ISSUE,
      },
    ]);
  });
});

describe("decisionOverturnEvents records the owner's body edit of a defaulted decision", () => {
  it("records one decision.overturned for an owner body edit after the default", () => {
    expect(
      overturnsOf({ comments: DEFAULTED, edits: [edit(OWNER, AFTER)] }),
    ).toEqual([
      {
        id: `github:decision.overturned:edit:${AFTER}`,
        source: "github",
        kind: "decision.overturned",
        occurredAt: AFTER,
        number: ISSUE,
      },
    ]);
  });

  it("records each owner reopen and edit after the default, in time order", () => {
    const events = overturnsOf({
      comments: DEFAULTED,
      events: [reopen(OWNER, LATER)],
      edits: [edit(OWNER, AFTER)],
    });
    expect(events.map((event) => event.occurredAt)).toEqual([AFTER, LATER]);
  });
});

describe("decisionOverturnEvents records nothing for a role or another login", () => {
  it("records nothing for a role's reopen, which a sender-lined comment dates the same instant", () => {
    expect(
      overturnsOf({
        comments: [...DEFAULTED, comment(ROLE_BODY, AFTER)],
        events: [reopen(OWNER, AFTER)],
      }),
    ).toEqual([]);
  });

  it("records nothing for a role's body edit, which a sender-lined comment dates the same instant", () => {
    expect(
      overturnsOf({
        comments: [...DEFAULTED, comment(ROLE_BODY, AFTER)],
        edits: [edit(OWNER, AFTER)],
      }),
    ).toEqual([]);
  });

  it("records nothing for a reopen or an edit by a login other than the owner's", () => {
    expect(
      overturnsOf({
        comments: DEFAULTED,
        events: [reopen("someone-else", AFTER)],
        edits: [edit("someone-else", AFTER)],
      }),
    ).toEqual([]);
  });
});

describe("decisionOverturnEvents tells a role's action from the owner's by a few seconds", () => {
  it("records nothing for a role's reopen one second after its sender-lined comment, as gh issue reopen --comment writes them", () => {
    expect(
      overturnsOf({
        comments: [...DEFAULTED, comment(ROLE_BODY, AFTER)],
        events: [reopen(OWNER, PLUS_ONE_SECOND)],
      }),
    ).toEqual([]);
  });

  it("records nothing for a role's body edit one second after its sender-lined comment", () => {
    expect(
      overturnsOf({
        comments: [...DEFAULTED, comment(ROLE_BODY, AFTER)],
        edits: [edit(OWNER, PLUS_ONE_SECOND)],
      }),
    ).toEqual([]);
  });

  it("records the owner's reopen ten seconds after a role's comment, since the window is a few seconds", () => {
    expect(
      overturnsOf({
        comments: [...DEFAULTED, comment(ROLE_BODY, AFTER)],
        events: [reopen(OWNER, PLUS_TEN_SECONDS)],
      }),
    ).toEqual([
      {
        id: "github:decision.overturned:event:9",
        source: "github",
        kind: "decision.overturned",
        occurredAt: PLUS_TEN_SECONDS,
        number: ISSUE,
      },
    ]);
  });
});

describe("defaultedAt: when a decision default closed the decision", () => {
  it("names the time of the default comment", () => {
    expect(defaultedAt(DEFAULTED)).toBe(DEFAULTED_AT);
  });

  it("names nothing when the only default comment is an audit, which closes nothing", () => {
    expect(defaultedAt([comment(AUDIT_BODY, DEFAULTED_AT)])).toBeUndefined();
  });

  it("names nothing when no default comment is on the decision", () => {
    expect(defaultedAt([comment(ROLE_BODY, AFTER)])).toBeUndefined();
  });
});

describe("decisionOverturnEvents records nothing for a decision not closed by the default", () => {
  it("records nothing when the only default comment is an audit, which closes nothing", () => {
    expect(
      overturnsOf({
        comments: [comment(AUDIT_BODY, DEFAULTED_AT)],
        events: [reopen(OWNER, AFTER)],
        edits: [edit(OWNER, AFTER)],
      }),
    ).toEqual([]);
  });

  it("records nothing when no default comment is on the decision", () => {
    expect(
      overturnsOf({
        events: [reopen(OWNER, AFTER)],
        edits: [edit(OWNER, AFTER)],
      }),
    ).toEqual([]);
  });

  it("records nothing for an owner action dated before the default", () => {
    expect(
      overturnsOf({
        comments: DEFAULTED,
        events: [reopen(OWNER, BEFORE)],
        edits: [edit(OWNER, BEFORE)],
      }),
    ).toEqual([]);
  });
});
