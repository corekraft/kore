import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";

interface RepliedComment {
  readonly body: string;
  readonly at: string;
  readonly issue: number;
}

function replyName(reply: DecisionReply): string {
  switch (reply.kind) {
    case "option":
      return reply.ceiling === undefined
        ? `option ${reply.option}`
        : `option ${reply.option}, ceiling ${reply.ceiling}`;
    case "approve-all":
      return "approve all";
    case "free-text":
      return "free text";
    default:
      return reply.kind;
  }
}

export function repliesSince(input: {
  readonly postedAt: string;
  readonly comments: readonly RepliedComment[];
}): string[] {
  const posted = Date.parse(input.postedAt);
  return input.comments.flatMap((comment) => {
    if (!(Date.parse(comment.at) >= posted)) {
      return [];
    }
    const reply = classifyDecisionReply(
      comment.body,
      comment.issue,
      comment.at,
    );
    return reply === undefined
      ? []
      : [
          `the owner replied on #${comment.issue} at ${comment.at}: ${replyName(reply)}`,
        ];
  });
}
