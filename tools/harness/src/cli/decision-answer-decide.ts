import {
  decideAnswer,
  decisionBriefDedupeOn,
  markerAuthorsOn,
  decisionCharterMatcherOn,
  decisionFreeTextReadbackOn,
  decisionTwoWayCheckOn,
  decisionUnreadableVerdictOn,
  parseBrief,
  twoWayOf,
  type AnswerAction,
  type AnswerComment,
  type TrustedBodies,
} from "../decision/index.js";
import { ghJson, type Ledger } from "../ledger/index.js";
import type { IssueInput } from "../plan/index.js";
import type { CommandContext } from "../runtime/index.js";
import { carriedOfPort } from "./decision-carry.js";
import {
  trustedIssueComments,
  type AuthorTrust,
} from "./marker-author-reads.js";
import { markerTrustOf, ownerLogin } from "./poll-helpers.js";
import { openLedger } from "./ledger-commands.js";

export type Result<T> = { readonly value: T } | { readonly error: string };

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const obj = (value: unknown): Obj => (isObj(value) ? value : {});
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const entries = (value: unknown): Obj[] =>
  Array.isArray(value) ? value.map(obj) : [];

export async function repoName(
  context: CommandContext,
): Promise<Result<string>> {
  const view = await ghJson(context.deps.runner, "repo view", [
    "repo",
    "view",
    "--json",
    "nameWithOwner",
  ]);
  if (typeof view === "string") {
    return { error: view };
  }
  return { value: text(obj(view)["nameWithOwner"]) };
}

async function readComments(
  context: CommandContext,
  repo: string,
  number: number,
  trust: AuthorTrust | undefined,
): Promise<Result<AnswerComment[]>> {
  if (trust !== undefined) {
    const read = await trustedIssueComments(context, repo, number, trust);
    return "error" in read
      ? read
      : {
          value: read.value.map(({ body, createdAt, login }) => ({
            body,
            at: createdAt,
            login,
          })),
        };
  }
  const issue = await ghJson(context.deps.runner, "issue view", [
    "issue",
    "view",
    String(number),
    "--repo",
    repo,
    "--json",
    "comments",
  ]);
  if (typeof issue === "string") {
    return { error: issue };
  }
  return {
    value: entries(obj(issue)["comments"]).map((comment) => ({
      body: text(comment["body"]),
      at: text(comment["createdAt"]),
      login: text(obj(comment["author"])["login"]),
    })),
  };
}

export interface AnswerFlags {
  readonly twoWayOn: boolean;
  readonly readingOn: boolean;
  readonly charterOn?: boolean;
  readonly unreadableOn?: boolean;
  readonly chains?: Pick<Ledger, "listOfKind">;
  readonly trust?: AuthorTrust;
}

export async function answerFlagsOf(
  context: CommandContext,
): Promise<AnswerFlags | { readonly error: string }> {
  const { fs } = context.deps;
  const root = await context.deps.root();
  const trust = await markerTrustOf(
    context,
    (await markerAuthorsOn(fs, root)) === true,
  );
  if ("error" in trust) {
    return trust;
  }
  const flags = {
    twoWayOn: await decisionTwoWayCheckOn(fs, root),
    charterOn: await decisionCharterMatcherOn(fs, root),
    ...((await decisionUnreadableVerdictOn(fs, root))
      ? { unreadableOn: true }
      : {}),
    readingOn: await decisionFreeTextReadbackOn(fs, root),
    ...(trust.value === undefined ? {} : { trust: trust.value }),
  };
  if (!(await decisionBriefDedupeOn(fs, root))) {
    return flags;
  }
  const opened = await openLedger(context);
  return "error" in opened ? opened : { ...flags, chains: opened.ledger };
}

export function trustedBodiesPort(
  context: CommandContext,
  repo: string,
  trust: AuthorTrust | undefined,
): ((issue: number) => Promise<TrustedBodies>) | undefined {
  if (trust === undefined) {
    return undefined;
  }
  return async (issue) => {
    const read = await trustedIssueComments(context, repo, issue, trust);
    return "error" in read
      ? read
      : { value: read.value.map((comment) => comment.body) };
  };
}

export interface AnswerScope {
  readonly repo: string;
  readonly owner: string;
}

export async function scopeOf(
  context: CommandContext,
  repo: string,
): Promise<Result<AnswerScope>> {
  const owner = await ownerLogin(context, repo);
  return typeof owner === "string" ? { value: { repo, owner } } : owner;
}

export async function decideOne(
  context: CommandContext,
  { repo, owner }: AnswerScope,
  graph: readonly IssueInput[],
  decision: IssueInput,
  flags: AnswerFlags,
): Promise<Result<AnswerAction>> {
  const comments = await readComments(
    context,
    repo,
    decision.number,
    flags.trust,
  );
  if ("error" in comments) {
    return comments;
  }
  const carried =
    flags.chains &&
    (await carriedOfPort(
      context,
      repo,
      flags.chains,
      flags.unreadableOn === true,
      ...(flags.trust === undefined ? [] : [flags.trust]),
    )(decision.number));
  if (carried && "error" in carried) {
    return carried;
  }
  const parsed = parseBrief(decision.body);
  const route = twoWayOf(
    {
      issue: decision.number,
      body: decision.body,
      comments: comments.value.map((comment) => comment.body),
      ...(carried?.value && { carried: carried.value }),
    },
    flags.twoWayOn,
    flags.charterOn,
    ...(flags.unreadableOn ? [true] : []),
  );
  return {
    value: decideAnswer({
      issue: decision.number,
      state: decision.state,
      brief: "brief" in parsed ? parsed.brief : undefined,
      owner,
      comments: comments.value,
      twoWay: route,
      readingRules: flags.readingOn,
      graph,
      env: context.deps.env,
    }),
  };
}
