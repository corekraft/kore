import {
  issueAuthorsOf,
  type AuthorTrust,
  type MarkerAuthor,
} from "../marker-author/index.js";
import type { Runner, RunResult } from "../runtime/index.js";
import { LanesError } from "./lanes-error.js";
import {
  FILED_BY,
  IDEA_MARKER,
  type BdItem,
  type LanesSyncInput,
  type PlanIssue,
  type PlanPr,
} from "./plan.js";
import {
  enumOf,
  fieldOf,
  labelNames,
  numberOf,
  rowsIn,
  rowsOf,
  subIssueTotalOf,
  type Row,
} from "./reader-rows.js";

const LIMIT = "5000";
const BLOCKER_READS = 8;

async function read(
  runner: Runner,
  root: string,
  args: readonly string[],
): Promise<string> {
  const done: RunResult = await runner.run("gh", args, { cwd: root });
  if (done.code !== 0) {
    throw new LanesError(
      `gh ${args.slice(0, 2).join(" ")} failed: ${done.stderr.trim() || "no output"}. Check \`gh auth status\`, then rerun.`,
    );
  }
  return done.stdout;
}

async function readBdOf(
  runner: Runner,
  root: string,
  database: string,
  command: string,
  flags: readonly string[],
): Promise<string> {
  const done = await runner.run("bd", ["--db", database, command, ...flags], {
    cwd: root,
  });
  if (done.code !== 0) {
    throw new LanesError(
      `bd ${command} failed in bd database ${database}: ${done.stderr.trim() || "no output"}. Check that bd where in the checkout still names ${database} and that bd can open it, then rerun.`,
    );
  }
  return done.stdout;
}

function nameWithOwnerOf(output: string): unknown {
  try {
    const value: unknown = JSON.parse(output);
    return typeof value === "object" &&
      value !== null &&
      "nameWithOwner" in value
      ? value.nameWithOwner
      : undefined;
  } catch {
    return undefined;
  }
}

async function repoOf(runner: Runner, root: string): Promise<string> {
  const view = await read(runner, root, [
    "repo",
    "view",
    "--json",
    "nameWithOwner",
  ]);
  const name = nameWithOwnerOf(view);
  if (typeof name !== "string" || name === "") {
    throw new LanesError(
      "gh could not name this repository; run the command inside the checkout, then rerun.",
    );
  }
  return name;
}

async function blockersOf(
  runner: Runner,
  root: string,
  repo: string,
  number: number,
): Promise<PlanIssue["blockedBy"]> {
  const rows = rowsOf(
    await read(runner, root, [
      "api",
      `repos/${repo}/issues/${number}/dependencies/blocked_by`,
    ]),
    `gh api blocked_by of #${number}`,
  );
  return rows.map((row) => ({
    number: numberOf(row, "a blocker"),
    state: row["state"] === "closed" ? "CLOSED" : "OPEN",
  }));
}

async function blockersOfOpen(
  runner: Runner,
  root: string,
  repo: string,
  numbers: readonly number[],
): Promise<Map<number, PlanIssue["blockedBy"]>> {
  const found = new Map<number, PlanIssue["blockedBy"]>();
  for (let start = 0; start < numbers.length; start += BLOCKER_READS) {
    const chunk = numbers.slice(start, start + BLOCKER_READS);
    const lists = await Promise.all(
      chunk.map((number) => blockersOf(runner, root, repo, number)),
    );
    chunk.forEach((number, i) => found.set(number, lists[i] ?? []));
  }
  return found;
}

async function authorsOf(
  runner: Runner,
  root: string,
  repo: string,
): Promise<ReadonlyMap<number, MarkerAuthor | null>> {
  const found = issueAuthorsOf(
    await read(runner, root, [
      "api",
      `repos/${repo}/issues?state=open&per_page=100`,
      "--paginate",
      "--slurp",
    ]),
    repo,
  );
  if ("error" in found) {
    throw new LanesError(found.error);
  }
  return found.value;
}

async function readIssues(
  runner: Runner,
  root: string,
  repo: string,
  trust: AuthorTrust | undefined,
): Promise<PlanIssue[]> {
  const rows = rowsOf(
    await read(runner, root, [
      "issue",
      "list",
      "--state",
      "all",
      "--limit",
      LIMIT,
      "--json",
      "number,title,state,labels,body,subIssuesSummary",
    ]),
    "gh issue list",
  );
  const listed = rows.map((row) => {
    const number = numberOf(row, "an issue");
    return {
      number,
      title: fieldOf(row, "title"),
      state: enumOf(row["state"], ["OPEN", "CLOSED"], `issue #${number}`),
      labels: labelNames(row["labels"]),
      body: fieldOf(row, "body"),
      subIssues: subIssueTotalOf(row, number),
    };
  });
  const open = listed
    .filter((issue) => issue.state === "OPEN")
    .map((issue) => issue.number);
  const blockers = await blockersOfOpen(runner, root, repo, open);
  const authors =
    trust === undefined ? undefined : await authorsOf(runner, root, repo);
  return listed.map((issue) => ({
    ...issue,
    blockedBy: blockers.get(issue.number) ?? [],
    ...(authors === undefined ? {} : { author: authorOf(issue, authors) }),
  }));
}

function authorOf(
  issue: { number: number; state: string; body: string },
  authors: ReadonlyMap<number, MarkerAuthor | null>,
): MarkerAuthor | null {
  const found = authors.get(issue.number);
  if (found !== undefined) {
    return found;
  }
  const marked =
    issue.body.startsWith(IDEA_MARKER) || issue.body.startsWith(FILED_BY);
  if (issue.state === "OPEN" && marked) {
    throw new LanesError(
      `Issue #${issue.number} changed during the read, so its author cannot be checked. Rerun the sync.`,
    );
  }
  return null;
}

async function readPrs(runner: Runner, root: string): Promise<PlanPr[]> {
  const rows = rowsOf(
    await read(runner, root, [
      "pr",
      "list",
      "--state",
      "all",
      "--limit",
      LIMIT,
      "--json",
      "number,title,state,body,labels,mergeStateStatus",
    ]),
    "gh pr list",
  );
  return rows.map((row) => {
    const number = numberOf(row, "a pull request");
    return {
      number,
      title: fieldOf(row, "title"),
      state: enumOf(
        row["state"],
        ["OPEN", "CLOSED", "MERGED"],
        `PR #${number}`,
      ),
      body: fieldOf(row, "body"),
      labels: labelNames(row["labels"]),
      mergeState: fieldOf(row, "mergeStateStatus"),
    };
  });
}

function idOf(row: Row, database: string): string {
  const id = row["id"];
  if (typeof id !== "string" || id === "") {
    throw new LanesError(
      `bd list returned an item with no id from bd database ${database}; run bd doctor --db ${database} to find and repair it, then rerun.`,
    );
  }
  return id;
}

function blocksEdgesOf(edges: readonly Row[]): Map<string, string[]> {
  const byItem = new Map<string, string[]>();
  for (const edge of edges) {
    const type = edge["type"];
    const from = edge["issue_id"];
    const to = edge["depends_on_id"];
    if (
      (type === undefined || type === "blocks") &&
      typeof from === "string" &&
      typeof to === "string"
    ) {
      const list = byItem.get(from) ?? [];
      list.push(to);
      byItem.set(from, list);
    }
  }
  return byItem;
}

async function readBd(
  runner: Runner,
  root: string,
  database: string,
): Promise<BdItem[]> {
  const rows = rowsOf(
    await readBdOf(runner, root, database, "list", [
      "--all",
      "--flat",
      "--brief",
      "--json",
      "--limit",
      "0",
    ]),
    "bd list",
  );
  const dependsOn = blocksEdgesOf(
    rows.flatMap((row) => rowsIn(row["dependencies"])),
  );
  return rows.map((row) => {
    const id = idOf(row, database);
    return {
      id,
      status: fieldOf(row, "status"),
      priority: typeof row["priority"] === "number" ? row["priority"] : 2,
      labels: Array.isArray(row["labels"])
        ? row["labels"].filter(
            (label): label is string => typeof label === "string",
          )
        : [],
      dependsOn: dependsOn.get(id) ?? [],
    };
  });
}

export async function readLanesInput(
  runner: Runner,
  root: string,
  database: string,
  trust: AuthorTrust | undefined,
): Promise<LanesSyncInput> {
  const bd = await readBd(runner, root, database);
  const repo = await repoOf(runner, root);
  const issues = await readIssues(runner, root, repo, trust);
  const prs = await readPrs(runner, root);
  return { issues, prs, bd, trust };
}
