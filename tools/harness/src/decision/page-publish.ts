import { signedBody } from "../sender/index.js";
import { PageError } from "./page-error.js";
import { renderIndex, type OwnerItem } from "./page-index.js";
import { refuseUnscheduledRuns, type IssueRead } from "./page-live-runs.js";
import type { Finding } from "./page-shape.js";
import {
  parseTree,
  renderTree,
  withEntry,
  type TreeEntry,
} from "./page-tree.js";

export { PageError } from "./page-error.js";

export const PAGES_BRANCH = "owner-pages";
export const PAGES_BASE = "https://corekraft.github.io/kore/decisions";
const COMMAND = "decision page publish";
const FETCH = [
  "fetch",
  "--quiet",
  "origin",
  `+refs/heads/${PAGES_BRANCH}:refs/remotes/origin/${PAGES_BRANCH}`,
];

export interface PagePorts {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly git: (args: readonly string[], input?: string) => Promise<string>;
  readonly issue: (number: string) => Promise<{ number: string; repo: string }>;
  readonly readIssue: (number: string) => Promise<IssueRead>;
  readonly scan: (file: string, text: string) => Promise<void>;
  readonly openIssues: (repo: string) => Promise<OwnerItem[]>;
  readonly comments: (number: string, repo: string) => Promise<string[]>;
  readonly comment: (
    number: string,
    repo: string,
    body: string,
  ) => Promise<string>;
}

export type PublishResult =
  | {
      state: "published";
      pageUrl: string;
      commitSha: string;
      commentUrl: string;
    }
  | { state: "commented"; pageUrl: string; commentUrl: string }
  | { state: "unchanged"; pageUrl: string };

export interface PublishInput {
  readonly issue: string;
  readonly html: string;
  readonly research: readonly Finding[];
}

interface Branch {
  readonly parent: string;
  readonly root: readonly TreeEntry[];
  readonly decisions: readonly TreeEntry[];
  readonly pageSha: string;
  readonly changed: boolean;
}

const pageName = (issue: string): string => `${issue}.html`;

const commentBody = (pageUrl: string): string =>
  `Owner decision page for this item: ${pageUrl}\n\nThe page sets out the question, the intent, the diagrams and each option, with the exact reply to give.`;

async function readBranch(
  ports: PagePorts,
  issue: string,
  html: string,
): Promise<Branch> {
  await ports.git(FETCH);
  const parent = (
    await ports.git([
      "rev-parse",
      "--verify",
      `refs/remotes/origin/${PAGES_BRANCH}^{commit}`,
    ])
  ).trim();
  const root = parseTree(await ports.git(["ls-tree", "--full-tree", parent]));
  const decisionsEntry = root.find((entry) => entry.name === "decisions");
  const decisions =
    decisionsEntry === undefined
      ? []
      : parseTree(await ports.git(["ls-tree", decisionsEntry.sha]));
  const pageSha = (await ports.git(["hash-object", "--stdin"], html)).trim();
  const existing = decisions.find((entry) => entry.name === pageName(issue));
  return {
    parent,
    root,
    decisions,
    pageSha,
    changed: existing?.sha !== pageSha,
  };
}

async function mktree(
  ports: PagePorts,
  entries: readonly TreeEntry[],
): Promise<string> {
  return (await ports.git(["mktree"], renderTree(entries))).trim();
}

async function blob(ports: PagePorts, text: string): Promise<string> {
  return (await ports.git(["hash-object", "-w", "--stdin"], text)).trim();
}

function publishedNumbers(
  decisions: readonly TreeEntry[],
  issue: string,
): Set<number> {
  const numbers = decisions
    .map((entry) => /^(\d+)\.html$/.exec(entry.name)?.[1])
    .filter((number): number is string => number !== undefined)
    .map(Number);
  return new Set([...numbers, Number(issue)]);
}

async function commitPage(
  ports: PagePorts,
  issue: string,
  html: string,
  branch: Branch,
  repo: string,
): Promise<string> {
  const index = renderIndex(
    (await ports.openIssues(repo)).filter((item) =>
      publishedNumbers(branch.decisions, issue).has(item.number),
    ),
  );
  await ports.scan("index.html", index);
  const pageSha = await blob(ports, html);
  const indexSha = await blob(ports, index);
  const decisionsSha = await mktree(
    ports,
    withEntry(branch.decisions, {
      mode: "100644",
      type: "blob",
      sha: pageSha,
      name: pageName(issue),
    }),
  );
  const rootSha = await mktree(
    ports,
    withEntry(
      withEntry(branch.root, {
        mode: "040000",
        type: "tree",
        sha: decisionsSha,
        name: "decisions",
      }),
      { mode: "100644", type: "blob", sha: indexSha, name: "index.html" },
    ),
  );
  const commit = (
    await ports.git([
      "commit-tree",
      rootSha,
      "-p",
      branch.parent,
      "-m",
      `docs(decision): publish the owner page for #${issue}`,
    ])
  ).trim();
  await ports.git(["push", "origin", `${commit}:refs/heads/${PAGES_BRANCH}`]);
  return commit;
}

export async function publishPage(
  ports: PagePorts,
  input: PublishInput,
): Promise<PublishResult> {
  const pageUrl = `${PAGES_BASE}/${pageName(input.issue)}`;
  const sender = signedBody(ports.env, COMMAND, commentBody(pageUrl));
  if ("error" in sender) {
    throw new PageError(sender.error);
  }
  const target = await ports.issue(input.issue);
  await refuseUnscheduledRuns(input.research, input.issue, ports.readIssue);
  await ports.scan(`decisions/${pageName(input.issue)}`, input.html);
  const comments = await ports.comments(input.issue, target.repo);
  const branch = await readBranch(ports, input.issue, input.html);
  if (!branch.changed) {
    if (comments.some((body) => body.includes(pageUrl))) {
      return { state: "unchanged", pageUrl };
    }
    const commentUrl = await ports.comment(
      input.issue,
      target.repo,
      sender.body,
    );
    return { state: "commented", pageUrl, commentUrl };
  }
  const commitSha = await commitPage(
    ports,
    input.issue,
    input.html,
    branch,
    target.repo,
  );
  const commentUrl = await ports.comment(input.issue, target.repo, sender.body);
  return { state: "published", pageUrl, commitSha, commentUrl };
}
