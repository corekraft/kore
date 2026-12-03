import {
  readDomainDocuments,
  type Charter,
  type TreeDeps,
} from "../kb/index.js";
import type { Runner, RunResult } from "../runtime/index.js";
import { ProductsError } from "./error.js";
import type { ProductRow } from "./table.js";

export const FILE_LIMIT = 100;

const CONTEXT_MAP = "docs/domains/context-map.md";
const RERUN_ISSUE =
  "Check gh auth status and the issue number, then rerun harness products pr-paths with the same flags.";

export interface PullRequestView {
  body: string;
  files: string[];
}

interface TextFiles {
  readFile(path: string): Promise<string>;
}

async function gh(
  runner: Runner,
  root: string,
  args: readonly string[],
  failure: string,
  rerun: string,
): Promise<RunResult> {
  const result = await runner.run("gh", args, { cwd: root });
  if (result.code !== 0) {
    throw new ProductsError(
      `${failure}: ${result.stderr.trim() || "no output"}. ${rerun}`,
    );
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordOf(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined;
}

export function parsePullRequest(
  stdout: string,
  repo: string,
  pr: number,
): PullRequestView {
  const unreadable = new ProductsError(
    `gh returned unreadable output for PR #${pr}; rerun harness products pr-paths ${pr} --repo ${repo}.`,
  );
  let value: unknown;
  try {
    value = JSON.parse(stdout);
  } catch {
    throw unreadable;
  }
  const view = recordOf(value);
  if (view === undefined || !Array.isArray(view["files"])) {
    throw unreadable;
  }
  const body = view["body"] ?? "";
  if (typeof body !== "string") {
    throw unreadable;
  }
  const files = view["files"].map((file: unknown) => {
    const path = recordOf(file)?.["path"];
    if (typeof path !== "string") {
      throw unreadable;
    }
    return path;
  });
  if (files.length >= FILE_LIMIT) {
    throw new ProductsError(
      `gh lists ${FILE_LIMIT} changed files for PR #${pr}, the most one read takes, so the list may be cut short and no path is checked. Split the pull request below ${FILE_LIMIT} files, then rerun harness products pr-paths ${pr} --repo ${repo}.`,
    );
  }
  return { body, files };
}

export async function readPullRequest(
  runner: Runner,
  root: string,
  repo: string,
  pr: number,
): Promise<PullRequestView> {
  const result = await gh(
    runner,
    root,
    ["pr", "view", String(pr), "--repo", repo, "--json", "body,files"],
    `gh pr view failed for PR #${pr}`,
    `Check gh auth status and the PR number, then rerun harness products pr-paths ${pr} --repo ${repo}.`,
  );
  return parsePullRequest(result.stdout, repo, pr);
}

export async function readIssueLabels(
  runner: Runner,
  root: string,
  repo: string,
  issue: number,
): Promise<string[]> {
  const result = await gh(
    runner,
    root,
    ["issue", "view", String(issue), "--repo", repo, "--json", "labels"],
    `gh issue view failed for issue #${issue}`,
    RERUN_ISSUE,
  );
  const unreadable = new ProductsError(
    `gh returned unreadable labels for issue #${issue}; rerun harness products pr-paths with the same flags.`,
  );
  let value: unknown;
  try {
    value = JSON.parse(result.stdout);
  } catch {
    throw unreadable;
  }
  const labels = recordOf(value)?.["labels"];
  if (!Array.isArray(labels)) {
    throw unreadable;
  }
  return labels.map((label: unknown) => {
    const name = recordOf(label)?.["name"];
    if (typeof name !== "string") {
      throw unreadable;
    }
    return name;
  });
}

async function readIfPresent(
  files: TextFiles,
  path: string,
): Promise<string | undefined> {
  try {
    return await files.readFile(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

export async function readCharters(
  files: TextFiles,
  root: string,
  rows: readonly ProductRow[],
  contextMap: string,
): Promise<Charter[]> {
  const charterPaths = rows
    .filter((row) => row.kind === "domain" || row.kind === "dormant")
    .map((row) => `docs/domains/${row.slug}/CHARTER.md`);
  const texts = new Map<string, string>([[CONTEXT_MAP, contextMap]]);
  for (const path of charterPaths) {
    const text = await readIfPresent(files, `${root}/${path}`);
    if (text === undefined) {
      throw new ProductsError(
        `${path} is missing; the products table names its domain, so write the charter with an owns: list, then rerun.`,
      );
    }
    texts.set(path, text);
  }
  const tree: TreeDeps = {
    files: () => [CONTEXT_MAP, ...charterPaths],
    read: (path) => texts.get(path) ?? null,
  };
  const documents = readDomainDocuments(tree);
  if (documents.problems.length > 0) {
    throw new ProductsError(
      documents.problems
        .map(
          (problem) =>
            `${problem.file}:${problem.line}: ${problem.message}; ${problem.fix}`,
        )
        .join("\n"),
    );
  }
  return documents.charters;
}
