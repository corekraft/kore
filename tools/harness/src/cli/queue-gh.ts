import { FlagError } from "../flag/index.js";
import { markerAuthorsOn, type AuthorTrust } from "../marker-author/index.js";
import type { OpenPr } from "../queue/index.js";
import type { CommandContext } from "../runtime/index.js";
import { markerTrustOf } from "./poll-helpers.js";
import { QueueError } from "./queue-error.js";

const APPROVED_LABEL = "ready-for-agent";

export async function frontierTrust(
  context: CommandContext,
  root: string,
): Promise<AuthorTrust | undefined> {
  let on: boolean;
  try {
    on = (await markerAuthorsOn(context.deps.fs, root)) === true;
  } catch (error) {
    if (!(error instanceof FlagError)) {
      throw error;
    }
    throw new QueueError(
      `The local flag overlay could not be read, so the marker-known-authors flag cannot be checked, with the flag on or off. ${error.message}`,
    );
  }
  const trust = await markerTrustOf(context, on);
  if ("error" in trust) {
    throw new QueueError(trust.error);
  }
  return trust.value;
}

export async function gh(
  context: CommandContext,
  args: string[],
  root: string,
) {
  const done = await context.deps.runner.run("gh", args, { cwd: root });
  if (done.code !== 0) {
    throw new QueueError(
      `gh ${args.slice(0, 2).join(" ")} failed: ${done.stderr.trim() || "no output"}. Check \`gh auth status\`, then rerun.`,
    );
  }
  return done.stdout;
}

function parsed(text: string, what: string): unknown[] {
  try {
    const value: unknown = JSON.parse(text);
    if (Array.isArray(value)) {
      return value;
    }
  } catch {}
  throw new QueueError(`gh returned unreadable ${what}; rerun the command.`);
}

const rowsOf = (text: string, what: string) =>
  parsed(text, what).filter(
    (row): row is Record<string, unknown> =>
      typeof row === "object" && row !== null,
  );

export async function repoName(context: CommandContext, root: string) {
  const view = await gh(
    context,
    ["repo", "view", "--json", "nameWithOwner"],
    root,
  );
  try {
    const name = (JSON.parse(view) as { nameWithOwner?: unknown })
      .nameWithOwner;
    if (typeof name === "string" && name !== "") {
      return name;
    }
  } catch {}
  throw new QueueError(
    "gh could not tell which repository this is; run it inside the repository.",
  );
}

export async function listRows(
  context: CommandContext,
  repo: string,
  root: string,
  args: string[],
  what: string,
) {
  return rowsOf(
    await gh(context, [...args, "--repo", repo, "--limit", "200"], root),
    what,
  );
}

export async function approvedIssues(
  context: CommandContext,
  repo: string,
  root: string,
) {
  const rows = await listRows(
    context,
    repo,
    root,
    [
      "issue",
      "list",
      "--label",
      APPROVED_LABEL,
      "--state",
      "open",
      "--json",
      "number,createdAt",
    ],
    "issue list",
  );
  const approved = new Map<number, string>();
  for (const row of rows) {
    if (
      typeof row["number"] === "number" &&
      typeof row["createdAt"] === "string"
    ) {
      approved.set(row["number"], row["createdAt"]);
    }
  }
  return approved;
}

const REFERENCE = /Refs #(\d+)/g;

export function mergedPrsByIssue(
  rows: readonly Record<string, unknown>[],
): Map<number, number> {
  const newest = new Map<number, { pr: number; merged: boolean }>();
  const numbered = rows
    .filter((row) => typeof row["number"] === "number")
    .sort((a, b) => Number(a["number"]) - Number(b["number"]));
  for (const row of numbered) {
    const body = typeof row["body"] === "string" ? row["body"] : "";
    for (const match of body.matchAll(REFERENCE)) {
      newest.set(Number(match[1]), {
        pr: Number(row["number"]),
        merged: typeof row["mergedAt"] === "string",
      });
    }
  }
  const merged = new Map<number, number>();
  for (const [issue, ref] of newest) {
    if (ref.merged) {
      merged.set(issue, ref.pr);
    }
  }
  return merged;
}

export async function mergedPullRequests(
  context: CommandContext,
  repo: string,
  root: string,
) {
  return mergedPrsByIssue(
    await listRows(
      context,
      repo,
      root,
      ["pr", "list", "--state", "all", "--json", "number,body,mergedAt"],
      "PR list",
    ),
  );
}

export async function openPullRequests(
  context: CommandContext,
  repo: string,
  root: string,
) {
  const rows = await listRows(
    context,
    repo,
    root,
    ["pr", "list", "--state", "open", "--json", "number,headRefOid"],
    "PR list",
  );
  const openPrs: OpenPr[] = [];
  for (const row of rows) {
    if (
      typeof row["number"] === "number" &&
      typeof row["headRefOid"] === "string"
    ) {
      openPrs.push({ number: row["number"], head: row["headRefOid"] });
    }
  }
  return openPrs;
}
