const PULL_SEARCH = `query ($q: String!, $after: String) {
  search(query: $q, type: ISSUE, first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest {
      body createdAt mergedAt updatedAt
    } }
  }
}`;
const LABELS_PER_ISSUE = 20;

export interface PullNode {
  createdAt: string;
  mergedAt: string | null;
  updatedAt: string;
  issues: number[];
}

export interface PullPage {
  hasNextPage: boolean;
  endCursor: string | null;
  pulls: PullNode[];
}

export type IssueLabels = Map<number, string[]>;

export function pullSearchBody(
  repo: string,
  qualifiers: string,
  after: string | null = null,
): string {
  return JSON.stringify({
    query: PULL_SEARCH,
    variables: { q: `repo:${repo} is:pr ${qualifiers}`, after },
  });
}

export function labelsQueryBody(repo: string, numbers: number[]): string {
  const [owner = "", name = ""] = repo.split("/");
  const fields = numbers
    .map(
      (number) =>
        `i${number}: issue(number: ${number}) { labels(first: ${LABELS_PER_ISSUE}) { nodes { name } } }`,
    )
    .join(" ");
  return JSON.stringify({
    query: `query ($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields} } }`,
    variables: { owner, name },
  });
}

export function issuesNamedBy(body: string, repo: string): number[] {
  const refs = [...body.matchAll(/\bRefs #(\d+)\b/gu)].map((match) =>
    Number(match[1]),
  );
  const links = body
    .split(`github.com/${repo}/issues/`)
    .slice(1)
    .flatMap((rest) => {
      const digits = /^\d+/u.exec(rest);
      return digits === null ? [] : [Number(digits[0])];
    });
  return [...refs, ...links];
}

export function pageOf(body: unknown, repo: string): PullPage | null {
  if (!isRecord(body) || body.errors !== undefined) {
    return null;
  }
  const search = isRecord(body.data) ? body.data.search : undefined;
  if (!isRecord(search) || !isRecord(search.pageInfo)) {
    return null;
  }
  const pulls: PullNode[] = [];
  for (const node of nodesOf(search)) {
    const pull = pullOf(node, repo);
    if (pull === null) {
      return null;
    }
    pulls.push(pull);
  }
  const { hasNextPage, endCursor } = search.pageInfo;
  if (typeof hasNextPage !== "boolean") {
    return null;
  }
  return {
    hasNextPage,
    endCursor: typeof endCursor === "string" ? endCursor : null,
    pulls,
  };
}

export function labelsByIssueOf(
  body: unknown,
  numbers: number[],
): IssueLabels | null {
  const repository =
    isRecord(body) && isRecord(body.data) ? body.data.repository : undefined;
  if (!isRecord(repository)) {
    return null;
  }
  return new Map(
    numbers.map((number) => [number, labelNamesOf(repository[`i${number}`])]),
  );
}

export function pullsNaming(
  pulls: PullNode[],
  label: string,
  labels: IssueLabels,
): PullNode[] {
  return pulls.filter((pull) =>
    pull.issues.some((number) => labels.get(number)?.includes(label) === true),
  );
}

export function reachesBack(latest: string | null, pulls: PullNode[]): boolean {
  const oldestUpdate = earliestOf(pulls.map((pull) => pull.updatedAt));
  return latest !== null && oldestUpdate !== null && latest >= oldestUpdate;
}

export function earliestOf(dates: string[]): string | null {
  return [...dates].sort()[0] ?? null;
}

export function latestOf(dates: string[]): string | null {
  return [...dates].sort().reverse()[0] ?? null;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pullOf(node: unknown, repo: string): PullNode | null {
  if (!isRecord(node)) {
    return null;
  }
  const { createdAt, mergedAt, updatedAt } = node;
  if (
    typeof createdAt !== "string" ||
    typeof updatedAt !== "string" ||
    (mergedAt !== null && typeof mergedAt !== "string")
  ) {
    return null;
  }
  const body = typeof node.body === "string" ? node.body : "";
  return {
    createdAt,
    mergedAt,
    updatedAt,
    issues: [...new Set(issuesNamedBy(body, repo))],
  };
}

function labelNamesOf(issue: unknown): string[] {
  return nodesOf(isRecord(issue) ? issue.labels : undefined).flatMap((label) =>
    isRecord(label) && typeof label.name === "string" ? [label.name] : [],
  );
}

function nodesOf(value: unknown): unknown[] {
  return isRecord(value) && Array.isArray(value.nodes) ? value.nodes : [];
}
