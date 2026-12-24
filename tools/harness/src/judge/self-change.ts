import {
  modelFamilyOf,
  type FileSystem,
  type Runner,
} from "../runtime/index.js";
import { changeWriters, type ChangeCommit } from "./change-authors.js";
import { carriedHeads, type CarryOption } from "./checks-review.js";
import { ACTIVATION, type Pattern } from "./declaration.js";
import { LIGHT_PATH_FLAG } from "./light-path.js";
import { isListedReviewer } from "./reviewers.js";
import { localFlagOn } from "./self-change-flag.js";
import {
  bodyAuthorTrusted,
  trustedPrComments,
  trustOf,
  type JudgeTrust,
} from "./trusted-comments.js";

const JUDGE_PATH = "tools/harness/src/judge/";

export interface SelfCheck {
  result: "pass" | "fail" | "missing";
  detail?: string;
}

export function challengeRequired(
  pattern: Pattern | undefined,
  changedPaths: readonly string[],
): boolean {
  return (
    pattern === ACTIVATION ||
    changedPaths.some((path) => path.startsWith(JUDGE_PATH))
  );
}

export interface CarryRead extends CarryOption {
  readonly runner: Runner;
  readonly repo: string;
}

export interface ChallengeRead {
  fs: FileSystem;
  root: string;
  view: SelfChangeView;
  reviewers: readonly string[];
  pattern: Pattern | undefined;
  paths: readonly string[];
  readWriter?: ReadWriter | undefined;
  readCommits: () => Promise<readonly ChangeCommit[]>;
  carry?: CarryRead | undefined;
}

export async function challengeOf(
  read: ChallengeRead,
): Promise<{ lightChallenge?: SelfCheck }> {
  const { fs, root, view, reviewers, pattern, paths, carry } = read;
  if (
    !challengeRequired(pattern, paths) ||
    !(await localFlagOn(fs, root, LIGHT_PATH_FLAG))
  ) {
    return {};
  }
  const writerOf = read.readWriter ?? (() => undefined);
  const commits = await read.readCommits();
  const trust = await trustOf(fs, root);
  const heads = await challengedHeads(root, view, reviewers, trust, carry);
  return {
    lightChallenge: selfChangeCheck(view, reviewers, writerOf, commits, {
      trust,
      heads,
    }),
  };
}

export async function challengedHeads(
  root: string,
  view: SelfChangeView,
  reviewers: readonly string[],
  trust: JudgeTrust,
  carry?: CarryRead,
): Promise<string[]> {
  if (carry === undefined) {
    return [view.headSha];
  }
  return carriedHeads(
    { runner: carry.runner, root, repo: carry.repo },
    view.headSha,
    earlierMarkerHeads(view, reviewers, trust),
    carry,
  );
}

export const CHALLENGE_VERDICTS = ["agree", "disagree"] as const;
export type ChallengeVerdict = (typeof CHALLENGE_VERDICTS)[number];

const CHALLENGER = "challenger";
const MARKER =
  /^<!-- loop-challenge verdict=(agree|disagree) head=([0-9a-f]{40}) -->\r?$/gm;

export function challengeMarker(
  verdict: ChallengeVerdict,
  head: string,
): string {
  return `<!-- loop-challenge verdict=${verdict} head=${head} -->`;
}

export type ReadWriter = (body: string) =>
  | {
      readonly role: string;
      readonly session: string;
      readonly model: string;
    }
  | undefined;

const AUTHOR =
  /^<!-- loop-change-author session=([a-z0-9_-]+) model=([a-z0-9][a-z0-9._-]{0,99}) -->\r?$/gm;

export interface Author {
  readonly session: string;
  readonly model: string;
}

export function authorMarker({ session, model }: Author): string {
  return `<!-- loop-change-author session=${session} model=${model} -->`;
}

function untrustedNote(view: SelfChangeView, trust: JudgeTrust): string {
  return readAuthors(view.body).length > 0 &&
    !bodyAuthorTrusted(view.author, trust)
    ? "the author of this pull request is not a trusted account (marker-known-authors), so its author marker does not count. "
    : "";
}

export function markedAuthors(
  view: SelfChangeView,
  trust: JudgeTrust,
): Author[] {
  return bodyAuthorTrusted(view.author, trust) ? readAuthors(view.body) : [];
}

export function readAuthors(body: string): Author[] {
  return [...body.matchAll(AUTHOR)].map(([, session = "", model = ""]) => ({
    session,
    model,
  }));
}

export interface SelfChangeView {
  author?: { readonly login: string; readonly type: string } | undefined;
  body: string;
  comments: {
    author?: string | undefined;
    type?: string | undefined;
    body: string;
    createdAt: string;
  }[];
  headSha: string;
}

function earlierMarkerHeads(
  view: SelfChangeView,
  reviewers: readonly string[],
  trust: JudgeTrust,
): string[] {
  const named = trustedPrComments(view.comments, trust)
    .filter((comment) => isListedReviewer(comment, reviewers))
    .flatMap((comment) =>
      [...comment.body.matchAll(MARKER)].map((marker) => marker[2] ?? ""),
    );
  return [...new Set(named)].filter(
    (head) => head !== "" && head !== view.headSha,
  );
}

function verdictsOn(
  view: SelfChangeView,
  reviewers: readonly string[],
  writerOf: ReadWriter,
  heads: readonly string[],
  trust: JudgeTrust,
) {
  return trustedPrComments(view.comments, trust)
    .filter((comment) => isListedReviewer(comment, reviewers))
    .flatMap((comment) => {
      const markers = [...comment.body.matchAll(MARKER)];
      const [, verdict, head] = markers[0] ?? [];
      if (markers.length !== 1 || !heads.includes(head ?? "")) {
        return [];
      }
      const writer = writerOf(comment.body);
      return writer?.role === CHALLENGER
        ? [{ writer, verdict, at: Date.parse(comment.createdAt) }]
        : [];
    })
    .sort((a, b) => a.at - b.at);
}

export function selfChangeCheck(
  view: SelfChangeView,
  reviewers: readonly string[],
  writerOf: ReadWriter,
  commits: readonly ChangeCommit[],
  {
    trust,
    heads = [view.headSha],
  }: { trust: JudgeTrust; heads?: readonly string[] },
): SelfCheck {
  const authors = markedAuthors(view, trust);
  if (authors.length === 0) {
    const untrusted = untrustedNote(view, trust);
    return {
      result: "fail",
      detail:
        untrusted +
        "this pull request names no author model, so no challenger can be checked against it; close it and open it again with `harness pr open` from a spawned session while the light-path flag is on, since only then does pr open write the author marker; with light-path off, open it with `harness pr open --idea <n>` naming a harness idea, from a spawned session while loop-self-change is on",
    };
  }
  const writers = changeWriters(authors, commits);
  if ("unknown" in writers) {
    return {
      result: "fail",
      detail: `${writers.unknown} Then have a challenger judge the new head.`,
    };
  }
  const models = writers.models;
  const sessions = new Set(authors.map((author) => author.session));
  const head = view.headSha.slice(0, 8);
  const covered = new Set<string>();
  for (const { writer, verdict } of verdictsOn(
    view,
    reviewers,
    writerOf,
    heads,
    trust,
  )) {
    if (sessions.has(writer.session)) {
      return {
        result: "fail",
        detail: `the verdict for head ${head} is from session ${writer.session}, which wrote part of this change; the challenger must be another session`,
      };
    }
    if (verdict === "disagree") {
      return {
        result: "fail",
        detail: `the challenger ${writer.session} disagrees with head ${head}; read its reason on the PR, push a new head that answers it, then have a challenger run \`harness judge challenge <pr>\` again`,
      };
    }
    const others = models.filter(
      (model) => modelFamilyOf(model) !== modelFamilyOf(writer.model),
    );
    if (others.length === 0) {
      return {
        result: "fail",
        detail: `the verdict for head ${head} is from session ${writer.session} on ${writer.model}, and the change was written on ${models.join(" and ")}; the challenger must be another session on a model in another model family than ${writer.model}`,
      };
    }
    others.forEach((model) => covered.add(model));
  }
  const uncovered = models.filter((model) => !covered.has(model));
  if (uncovered.length > 0) {
    return {
      result: "missing",
      detail: `no challenger verdict for head ${head} covers ${uncovered.join(", ")}; spawn a challenger on a model in another model family than ${uncovered.join(" or ")} to run \`harness judge challenge <pr>\`, which posts only while the light-path or the loop-self-change flag is on`,
    };
  }
  return { result: "pass" };
}
