import { readSender } from "../sender/index.js";
import { when, type Raw } from "./github-gh.js";
import type { EventInput } from "./schema.js";

export const VERDICT_CATEGORY = "evidence-verdict";

const CATEGORY_LINE = new RegExp(`^Decision \\(${VERDICT_CATEGORY}\\)$`, "m");
const QUESTION = /^Question: .*?PR #(\d+) at head ([0-9a-f]{7,40})\b/m;
const DECISION = /^Decision: (REAL|FALSE):/m;

const isAdvisorDecision = (body: string): boolean => {
  const sender = readSender(body);
  return (
    sender?.session?.role === "advisor" && sender.command === "decision make"
  );
};

function verdictOf(issueComment: Raw): EventInput | undefined {
  const body =
    typeof issueComment["body"] === "string" ? issueComment["body"] : "";
  if (!CATEGORY_LINE.test(body) || !isAdvisorDecision(body)) {
    return undefined;
  }
  const question = QUESTION.exec(body);
  const decision = DECISION.exec(body);
  const at = when(issueComment["created_at"]);
  if (
    question?.[1] === undefined ||
    question[2] === undefined ||
    decision?.[1] === undefined ||
    at === undefined
  ) {
    return undefined;
  }
  return {
    id: `github:evidence.verdict:${String(issueComment["id"])}`,
    source: "github",
    kind: "evidence.verdict",
    occurredAt: at,
    number: Number(question[1]),
    head: question[2],
    label: decision[1] === "REAL" ? "real" : "false",
  };
}

export function verdictEvents(comments: Raw[]): EventInput[] {
  return comments
    .map(verdictOf)
    .filter((event): event is EventInput => event !== undefined);
}
