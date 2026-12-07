import {
  PAGES_BRANCH,
  type PageState,
  type PageStateOf,
} from "../decision/index.js";
import { ghJson, repositoryGraphql } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";
import {
  readOwnerLabelled,
  readPagedNumbers,
} from "./flow-scorecard-owner-items.js";
import { pagelessOf, type PagelessRead } from "./decision-pageless.js";

type Obj = Record<string, unknown>;

const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;

const instantOf = (text: unknown): number | undefined => {
  if (typeof text !== "string") {
    return undefined;
  }
  const instant = Date.parse(text);
  return Number.isNaN(instant) ? undefined : instant;
};

function lastCommitTime(commits: unknown): number | undefined {
  const first = Array.isArray(commits) ? commits[0] : undefined;
  const committer =
    isObj(first) &&
    isObj(first["commit"]) &&
    isObj(first["commit"]["committer"])
      ? first["commit"]["committer"]
      : undefined;
  return instantOf(committer?.["date"]);
}

function bodyEditTime(repository: unknown): number | undefined {
  const issue =
    isObj(repository) && isObj(repository["issue"]) ? repository["issue"] : {};
  return instantOf(issue["lastEditedAt"]) ?? instantOf(issue["createdAt"]);
}

const unknownBecause = (cause: string): PageState => ({
  state: "unknown",
  cause,
});

async function stateOfPage(
  runner: Runner,
  repo: string,
  issue: number,
): Promise<PageState> {
  const commits = await ghJson(
    runner,
    `last commit of decisions/${issue}.html`,
    [
      "api",
      "--method",
      "GET",
      `repos/${repo}/commits?sha=${PAGES_BRANCH}&path=decisions/${issue}.html&per_page=1`,
    ],
  );
  if (typeof commits === "string") {
    return unknownBecause(commits);
  }
  const committed = lastCommitTime(commits);
  if (committed === undefined) {
    return unknownBecause(
      `gh found no commit of decisions/${issue}.html on ${PAGES_BRANCH}`,
    );
  }
  const body = await repositoryGraphql(
    runner,
    `issue #${issue} body edit`,
    repo,
    `issue(number: ${issue}) { createdAt lastEditedAt }`,
  );
  if (typeof body === "string") {
    return unknownBecause(body);
  }
  const edited = bodyEditTime(body);
  if (edited === undefined) {
    return unknownBecause(`gh printed no body time for issue #${issue}`);
  }
  return { state: edited > committed ? "stale" : "current" };
}

export function pageStateReader(runner: Runner, repo: string): PageStateOf {
  let listing: ReturnType<typeof readPagedNumbers> | undefined;
  return async (issue) => {
    listing ??= readPagedNumbers(runner, repo);
    const paged = await listing;
    if (typeof paged === "string") {
      return unknownBecause(paged);
    }
    if (!paged.has(issue)) {
      return { state: "missing" };
    }
    return stateOfPage(runner, repo, issue);
  };
}

export async function bodyEditedAt(
  runner: Runner,
  repo: string,
  issue: number,
): Promise<string | { readonly error: string }> {
  const body = await repositoryGraphql(
    runner,
    `issue #${issue} body edit`,
    repo,
    `issue(number: ${issue}) { createdAt lastEditedAt }`,
  );
  if (typeof body === "string") {
    return { error: body };
  }
  const record = isObj(body) && isObj(body["issue"]) ? body["issue"] : {};
  const at = record["lastEditedAt"] ?? record["createdAt"];
  return typeof at === "string" && at !== ""
    ? at
    : { error: `gh printed no body time for issue #${issue}` };
}

export function pagelessReaderOf(
  runner: Runner,
  repo: string,
): () => Promise<PagelessRead> {
  const pageOf = pageStateReader(runner, repo);
  return () => pagelessOf(() => readOwnerLabelled(runner, repo), pageOf);
}
