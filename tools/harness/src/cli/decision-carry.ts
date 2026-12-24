import {
  carriedRound,
  DecisionError,
  type CarriedOf,
  type CarryPorts,
} from "../decision/index.js";
import { ghJson, type Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { roundPorts } from "./decision-post-dedupe.js";
import {
  trustedIssueComments,
  type AuthorTrust,
  type MarkerComment,
} from "./marker-author-reads.js";

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const obj = (value: unknown): Obj => (isObj(value) ? value : {});
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

export type AuthoredView = Obj & {
  readonly comments: readonly MarkerComment[];
};

export async function authoredIssueView(
  context: CommandContext,
  repo: string,
  issue: number,
  fields: string,
  trust: AuthorTrust,
): Promise<{ readonly value: AuthoredView } | { readonly error: string }> {
  const read = await ghJson(context.deps.runner, "issue view", [
    "issue",
    "view",
    String(issue),
    "--repo",
    repo,
    "--json",
    fields,
  ]);
  if (typeof read === "string") {
    return { error: read };
  }
  const comments = await trustedIssueComments(context, repo, issue, trust);
  return "error" in comments
    ? comments
    : { value: { ...obj(read), comments: comments.value } };
}

function unreadableAt(issue: number, reason: string): DecisionError {
  return new DecisionError(
    `The supersession chain cannot be read at #${issue}: ${reason} Check that issue with gh issue view ${issue}, then rerun the same command.`,
  );
}

export function carriedOfPort(
  context: CommandContext,
  repo: string,
  ledger: Pick<Ledger, "listOfKind">,
  unreadableOn = false,
  trust: AuthorTrust | undefined,
): CarriedOf {
  async function viewTrusted(issue: number, owner: AuthorTrust): Promise<Obj> {
    const read = await authoredIssueView(context, repo, issue, "body", owner);
    if ("error" in read) {
      throw unreadableAt(issue, read.error);
    }
    return read.value;
  }
  async function view(issue: number): Promise<Obj> {
    if (trust !== undefined) {
      return viewTrusted(issue, trust);
    }
    const read = await ghJson(context.deps.runner, "issue view", [
      "issue",
      "view",
      String(issue),
      "--repo",
      repo,
      "--json",
      "body,comments",
    ]);
    if (typeof read === "string") {
      throw unreadableAt(issue, read);
    }
    return obj(read);
  }
  const ports: CarryPorts = {
    ...roundPorts(ledger, async (issue) => {
      const { comments } = await view(issue);
      return (Array.isArray(comments) ? comments.map(obj) : []).map(
        (comment) => ({
          body: text(comment["body"]),
          url: text(comment["url"]),
        }),
      );
    }),
    body: async (issue) => text((await view(issue))["body"]),
  };
  return async (issue) => {
    try {
      return { value: await carriedRound(ports, issue, unreadableOn) };
    } catch (error) {
      if (error instanceof DecisionError) {
        return { error: error.message };
      }
      throw error;
    }
  };
}
