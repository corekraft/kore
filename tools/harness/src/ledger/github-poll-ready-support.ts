type Raw = Record<string, unknown>;

export interface ReadyGh {
  search?: unknown;
  timeline?: Raw[][] | string;
  blockers?: Raw[] | string;
}

export const readyIssue = (number: number, openBlockers = 0) => ({
  number,
  createdAt: "2026-01-05T00:00:00Z",
  issueDependenciesSummary: { blockedBy: openBlockers },
});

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

export const labelled = (id: number, name: string, created: string) => ({
  id,
  event: "labeled",
  created_at: created,
  label: { name },
});

export const blockedBy = (id: number, created: string) => ({
  id,
  event: "blocked_by_added",
  created_at: created,
});

export const closedBlocker = (number: number, closed: string) => ({
  number,
  state: "closed",
  closed_at: closed,
});

export const fullPage = (): Raw[] =>
  Array.from({ length: 100 }, (_, i) => ({
    id: 1000 + i,
    event: "commented",
    created_at: "2026-01-06T00:00:00Z",
  }));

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
