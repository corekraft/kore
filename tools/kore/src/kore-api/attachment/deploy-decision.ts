import type { Answer } from "./attach.js";

export type DeployDecision =
  { kind: "proceed" } | { kind: "stop"; reason: string; nextStep: string };

type Refusal = Extract<Answer, { kind: "refused" }>;

export function deployDecision(answers: readonly Answer[]): DeployDecision {
  const refusal = answers.find(isRefusal);
  if (refusal === undefined) {
    return { kind: "proceed" };
  }
  return { kind: "stop", reason: refusal.reason, nextStep: refusal.nextStep };
}

function isRefusal(answer: Answer): answer is Refusal {
  return answer.kind === "refused";
}
