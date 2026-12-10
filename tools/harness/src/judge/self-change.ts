import type { FileSystem, Runner } from "../runtime/index.js";
import { carriedHeads, type CarryOption } from "./checks-review.js";
import { ACTIVATION, type Pattern } from "./declaration.js";
import { LIGHT_PATH_FLAG } from "./light-path.js";
import { localFlagOn } from "./self-change-flag.js";

const JUDGE_PATH = "tools/harness/src/judge/";

export interface SelfCheck {
  result: "pass" | "fail" | "missing";
  detail?: string;
}

export interface CarryRead extends CarryOption {
  readonly runner: Runner;
  readonly repo: string;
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

export interface ChallengeRead {
  fs: FileSystem;
  root: string;
  view: SelfChangeView;
  reviewers: readonly string[];
  pattern: Pattern | undefined;
  paths: readonly string[];
  readWriter?: ReadWriter | undefined;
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
  const heads =
    carry === undefined
      ? [view.headSha]
      : await carriedHeads(
          { runner: carry.runner, root, repo: carry.repo },
          view.headSha,
          earlierMarkerHeads(view, reviewers),
          carry,
        );
  return { lightChallenge: selfChangeCheck(view, reviewers, writerOf, heads) };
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

export function readAuthor(body: string): Author | undefined {
  const found = [...body.matchAll(AUTHOR)];
  const [, session, model] = found[0] ?? [];
  return found.length === 1 && session !== undefined && model !== undefined
    ? { session, model }
    : undefined;
}

export interface SelfChangeView {
  body: string;
  comments: { author: string; body: string; createdAt: string }[];
  headSha: string;
}

function earlierMarkerHeads(
  view: SelfChangeView,
  reviewers: readonly string[],
): string[] {
  const named = view.comments
    .filter((comment) => reviewers.includes(comment.author))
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
) {
  return view.comments
    .filter((comment) => reviewers.includes(comment.author))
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
  heads: readonly string[] = [view.headSha],
): SelfCheck {
  const author = readAuthor(view.body);
  if (author === undefined) {
    return {
      result: "fail",
      detail:
        "this pull request names no author model, so no challenger can be checked against it; close it and open it again with `harness pr open` from a spawned session while the light-path flag is on, since only then does pr open write the author marker; with light-path off, open it with `harness pr open --idea <n>` naming a harness idea, from a spawned session while loop-self-change is on",
    };
  }
  const newest = verdictsOn(view, reviewers, writerOf, heads).at(-1);
  const head = view.headSha.slice(0, 8);
  if (newest === undefined) {
    return {
      result: "missing",
      detail: `no challenger verdict for head ${head}; spawn a challenger on a model other than ${author.model} to run \`harness judge challenge <pr>\`, which posts only while the light-path or the loop-self-change flag is on`,
    };
  }
  const { writer, verdict } = newest;
  if (writer.model === author.model || writer.session === author.session) {
    return {
      result: "fail",
      detail: `the verdict for head ${head} is from session ${writer.session} on ${writer.model}, and the author is session ${author.session} on ${author.model}; the challenger must be another session on another model`,
    };
  }
  return verdict === "agree"
    ? { result: "pass" }
    : {
        result: "fail",
        detail: `the challenger ${writer.session} disagrees with head ${head}; read its reason on the PR, push a new head that answers it, then have a challenger run \`harness judge challenge <pr>\` again`,
      };
}
