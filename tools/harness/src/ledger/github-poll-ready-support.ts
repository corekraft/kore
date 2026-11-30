// Fakes and data for the github-poll-ready unit spec: what the mocked
// github-gh helpers answer for the ready-for-agent search, each issue's
// timeline and its blockers. Only that spec uses them, so they stay beside it
// (ADR 0098). No unit is imported here.

type Raw = Record<string, unknown>;

/** What `gh` answers for a readiness read: each value, or a string as the helper's failure message. */
export interface ReadyGh {
  /** The readiness search's JSON, or the message `json` returns for it. */
  search?: unknown;
  /** The timeline of every candidate issue, one array per page, or a failure message. */
  timeline?: Raw[][] | string;
  /** The blockers of every candidate issue, or a failure message. */
  blockers?: Raw[] | string;
}

/** One open issue labelled ready-for-agent, as the readiness search answers it. */
export const readyIssue = (number: number, openBlockers = 0) => ({
  number,
  createdAt: "2026-01-05T00:00:00Z",
  issueDependenciesSummary: { blockedBy: openBlockers },
});

/**
 * The readiness search's answer for the given issues; `more` says a later page
 * exists, which `endCursor` names, and `issueCount` is the open issues the
 * search reports, the issues given when not stated.
 */
export const readySearch = (
  nodes: unknown[],
  more = false,
  endCursor: string | null = null,
  issueCount = nodes.length,
) => ({
  data: {
    search: {
      issueCount,
      pageInfo: { hasNextPage: more, endCursor },
      nodes,
    },
  },
});

/**
 * The given issues, as one search page after another, `size` to a page, each
 * but the last naming its cursor. Every page reports `issueCount` open issues.
 */
export const readyPages = (
  nodes: unknown[],
  size = 100,
  issueCount = nodes.length,
) =>
  Array.from({ length: Math.ceil(nodes.length / size) }, (_, i) => {
    const more = (i + 1) * size < nodes.length;
    return readySearch(
      nodes.slice(i * size, (i + 1) * size),
      more,
      more ? `cursor-${i + 1}` : null,
      issueCount,
    );
  });

/** A timeline event that sets a label. */
export const labelled = (id: number, name: string, created: string) => ({
  id,
  event: "labeled",
  created_at: created,
  label: { name },
});

/** A timeline event that links a blocker to the issue. */
export const blockedBy = (id: number, created: string) => ({
  id,
  event: "blocked_by_added",
  created_at: created,
});

/** A closed native blocker, as the blocked_by dependencies API lists it. */
export const closedBlocker = (number: number, closed: string) => ({
  number,
  state: "closed",
  closed_at: closed,
});

/** A full timeline page of events that change no readiness. */
export const fullPage = (): Raw[] =>
  Array.from({ length: 100 }, (_, i) => ({
    id: 1000 + i,
    event: "commented",
    created_at: "2026-01-06T00:00:00Z",
  }));

/** The answer the mocked `list` gives for one call, by what it reads and the page it asks for. */
export const listAnswer =
  (gh: ReadyGh) =>
  (_runner: unknown, what: string, args: string[]): Promise<Raw[] | string> => {
    if (what.endsWith("blockers")) {
      return Promise.resolve(gh.blockers ?? []);
    }
    if (typeof gh.timeline === "string") {
      return Promise.resolve(gh.timeline);
    }
    const page = Number(/&page=(\d+)/.exec(args.join(" "))?.[1] ?? "1");
    return Promise.resolve(gh.timeline?.[page - 1] ?? []);
  };
