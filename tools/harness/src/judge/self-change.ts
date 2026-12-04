import type { Check, PrView } from "./checks.js";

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

export type SelfChangeView = Pick<PrView, "body" | "comments" | "headSha">;

function verdictsOn(
  view: SelfChangeView,
  reviewers: readonly string[],
  writerOf: ReadWriter,
) {
  return view.comments
    .filter((comment) => reviewers.includes(comment.author))
    .flatMap((comment) => {
      const markers = [...comment.body.matchAll(MARKER)];
      const [, verdict, head] = markers[0] ?? [];
      if (markers.length !== 1 || head !== view.headSha) {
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
): Check {
  const author = writerOf(view.body);
  if (author === undefined) {
    return {
      result: "fail",
      detail:
        "this self-change names no author model, so no challenger can be checked against it; open it with `harness pr open --idea <n>` from a spawned session",
    };
  }
  const newest = verdictsOn(view, reviewers, writerOf).at(-1);
  const head = view.headSha.slice(0, 8);
  if (newest === undefined) {
    return {
      result: "missing",
      detail: `no challenger verdict for head ${head}; spawn a challenger on a model other than ${author.model} to run \`harness judge challenge <pr>\``,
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
        detail: `the challenger ${writer.session} disagrees with head ${head}`,
      };
}
