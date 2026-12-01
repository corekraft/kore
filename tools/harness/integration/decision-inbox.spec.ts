import { describe, expect, it } from "vitest";
import {
  checkRoute,
  parseBrief,
  parseWriterMarker,
  renderInbox,
  type BriefResult,
  type InboxItem,
  type Route,
} from "../src/decision/index.js";
import type { IssueInput } from "../src/plan/index.js";
import { unblockInputOf, unblockOf } from "../src/queue/index.js";
import {
  B901,
  B902,
  B903,
  B904,
  B905,
  B906,
  B929,
  CATEGORY_HEADING,
  RESERVED,
  VERDICTS,
} from "./decision-inbox-support.js";

// The decision inbox end to end (plan 18, ADR 0191): the brief parser reads each decision issue,
// the two-way check routes it, the unblock counter counts what it unblocks over graph's edges, and
// the renderer lays the inbox out. Fixtures only; no GitHub, no cluster, no clock.

const TODAY = "2026-11-29";

interface Fixture {
  readonly issue: number;
  readonly state: IssueInput["state"];
  readonly labels: readonly string[];
  readonly title: string;
  readonly createdAt: string;
  readonly blockedBy: readonly number[];
  readonly body: string;
}

function decision(
  issue: number,
  title: string,
  createdAt: string,
  body: string,
  state: IssueInput["state"] = "open",
): Fixture {
  return {
    issue,
    state,
    labels: ["shape:decision"],
    title,
    createdAt,
    blockedBy: [],
    body,
  };
}

/** A plain open ticket that waits on the given blockers; it carries no brief. */
function ticket(
  issue: number,
  blockedBy: readonly number[],
  labels: readonly string[] = [],
  state: IssueInput["state"] = "open",
): Fixture {
  return {
    issue,
    state,
    labels,
    title: `Ticket ${issue}`,
    createdAt: "2026-11-15T09:00:00Z",
    blockedBy,
    body: "",
  };
}

const FIXTURES: readonly Fixture[] = [
  decision(
    901,
    "Decision: keep the export path behind a flag",
    "2026-11-20T09:00:00Z",
    B901,
  ),
  decision(
    902,
    "Decision: accept the ADR as written",
    "2026-11-22T09:00:00Z",
    B902,
  ),
  decision(
    903,
    "Decision: pick the backup store",
    "2026-11-18T09:00:00Z",
    B903,
  ),
  decision(
    904,
    "Decision: retire the old export path",
    "2026-11-01T09:00:00Z",
    B904,
  ),
  decision(
    905,
    "Decision: move the queue to graph",
    "2026-11-10T09:00:00Z",
    B905,
  ),
  decision(
    906,
    "Decision: name the owner of the mirror",
    "2026-11-12T09:00:00Z",
    B906,
  ),
  // A question with no reserved category has no form: the advisor decides it, so it is no brief.
  {
    issue: 907,
    state: "open",
    labels: ["shape:decision"],
    title: "Which logging library does the CLI use?",
    createdAt: "2026-11-25T09:00:00Z",
    blockedBy: [],
    body: "Which logging library does the CLI use?",
  },
  decision(
    929,
    "Decision: settled already",
    "2026-11-03T09:00:00Z",
    B929,
    "closed",
  ),
  ticket(910, [901]),
  ticket(920, [903]),
  ticket(921, [903]),
  ticket(922, [921]),
  ticket(923, [904]),
  ticket(924, [905]),
  ticket(925, [905]),
  ticket(926, [925]),
  // A shared-file link is not a dependency, so it never counts toward the unblock count.
  ticket(927, [904], ["edge:hot-file"]),
  // A closed dependent is not waiting on anything, so it never counts either.
  ticket(928, [905], [], "closed"),
  ticket(930, [906]),
];

type Outcome = Route | "incomplete";

function toIssue(fixture: Fixture): IssueInput {
  return {
    number: fixture.issue,
    state: fixture.state,
    labels: fixture.labels,
    body: fixture.body,
    blockedBy: fixture.blockedBy,
    createdAt: fixture.createdAt,
  };
}

/**
 * Runs the four pieces over the fixtures. A decision issue with no category heading is a
 * question with no brief (brief undefined). A brief that fails to parse is incomplete. Every
 * other open decision takes the route the check gives: two-way rows carry the default's date,
 * one-way rows carry the count of open issues that transitively wait on them.
 */
function inboxOf(fixtures: readonly Fixture[]): {
  readonly items: InboxItem[];
  readonly outcomes: Map<number, Outcome>;
} {
  const edges = unblockInputOf(fixtures.map(toIssue));
  const items: InboxItem[] = [];
  const outcomes = new Map<number, Outcome>();
  for (const fixture of fixtures) {
    if (
      fixture.state !== "open" ||
      !fixture.labels.includes("shape:decision")
    ) {
      continue;
    }
    const parsed: BriefResult | undefined = fixture.body.includes(
      CATEGORY_HEADING,
    )
      ? parseBrief(fixture.body)
      : undefined;
    const author = parseWriterMarker(fixture.body)?.session ?? "";
    const routed = checkRoute({
      brief: parsed,
      matched: undefined,
      reserved: RESERVED,
      verdicts: VERDICTS,
      issue: fixture.issue,
      author,
    });
    const opened = fixture.createdAt.slice(0, 10);
    const base = { issue: fixture.issue, title: fixture.title, opened };
    if (parsed === undefined) {
      outcomes.set(fixture.issue, routed.route);
      continue;
    }
    if ("missing" in parsed) {
      outcomes.set(fixture.issue, "incomplete");
      items.push({ route: "incomplete", ...base, missing: parsed.missing });
      continue;
    }
    outcomes.set(fixture.issue, routed.route);
    if (routed.route === "two-way") {
      const { default: onSilence } = parsed.brief;
      if (onSilence.kind !== "dated") {
        throw new Error(
          `#${fixture.issue} routes two-way with no dated default`,
        );
      }
      items.push({
        route: "two-way",
        ...base,
        defaultDate: onSilence.date,
        counter: { kind: "none" },
      });
    } else if (routed.route === "one-way") {
      const unblocks = unblockOf(fixture.issue, edges).dependents.size;
      items.push({
        route: "one-way",
        ...base,
        unblocks,
        counter: { kind: "none" },
      });
    }
  }
  return { items, outcomes };
}

const EXPECTED_INBOX = [
  "Decision inbox as of 2026-11-29: one-way 3, two-way 2, incomplete 1",
  "One-way, by unblock count:",
  "- #905 Decision: move the queue to graph; unblocks 3; opened 2026-11-10; age 19 days",
  "- #903 Decision: pick the backup store; unblocks 3; opened 2026-11-18; age 11 days",
  "- #904 Decision: retire the old export path; unblocks 1; opened 2026-11-01; age 28 days",
  "Two-way, by default date:",
  "- #902 Decision: accept the ADR as written; opened 2026-11-22; age 7 days; default 2026-12-01",
  "- #901 Decision: keep the export path behind a flag; opened 2026-11-20; age 9 days; default 2026-12-05",
  "Incomplete briefs, listed so they can be fixed:",
  "- #906 Decision: name the owner of the mirror; opened 2026-11-12; age 17 days",
  "  - default: it has no date; write the default taken on silence and its date as YYYY-MM-DD, or none",
].join("\n");

describe("decision inbox across the parser, the two-way check, the unblock counter and the renderer (#2267)", () => {
  it("renders the fixture decisions in inbox order with the expected counts, leaving out the advisor's question and the closed decision", () => {
    const { items } = inboxOf(FIXTURES);

    expect(renderInbox({ today: TODAY, items, counterOn: false })).toBe(
      EXPECTED_INBOX,
    );
  });

  it("routes each fixture by the parser and the check, and counts only open, non-shared-file dependents", () => {
    const { outcomes } = inboxOf(FIXTURES);

    expect(Object.fromEntries(outcomes)).toEqual({
      901: "two-way",
      902: "two-way",
      903: "one-way",
      904: "one-way",
      905: "one-way",
      906: "incomplete",
      907: "advisor",
    });
  });
});
