import type { FlowReport } from "../flow/index.js";

type Writing = FlowReport["costWaiting"]["writing"];
type Bucket = Writing["noIdea"];

const money = (value: number) => `$${value}`;

function shareLine(share: Writing["share"]): string {
  if (share.status === "insufficient") {
    return `Writing attributed to an idea: not read, ${share.sessions} session(s), ${share.needed} needed`;
  }
  return `Writing attributed to an idea: ${Math.round(share.share * 10_000) / 100}% of writer tokens over ${share.sessions} session(s)`;
}

function bucketLine(name: string, bucket: Bucket): string {
  const dollars =
    bucket.dollars === null
      ? `insufficient prices (${(bucket.unpricedModels ?? []).join(", ")})`
      : money(bucket.dollars);
  return `Writing in ${name} (unattributed writer tokens): ${bucket.sessions} session(s), ${bucket.tokens} tokens, ${dollars}`;
}

export function writingLines(writing: Writing): string[] {
  return [
    shareLine(writing.share),
    bucketLine("no idea", writing.noIdea),
    bucketLine("no pull request", writing.noPullRequest),
    `Pull requests opened with no link to a writer (unjoinable): ${writing.unjoinable}`,
  ];
}
