export interface ProofStep {
  name: string;
  ticketNumber: number;
  title: string;
  real?: () => Promise<void>;
}

export const LANES_PROOF_STEPS: ProofStep[] = [
  {
    name: "queue-ordering",
    ticketNumber: 7482,
    title: "feat(lanes): the envoy of a product orders its queue",
  },
  {
    name: "claim-refusal",
    ticketNumber: 7484,
    title:
      "feat(lanes): the next claim for one sandbox, or a refusal that names the product that is next",
  },
  {
    name: "sandbox-creation",
    ticketNumber: 9379,
    title:
      "feat(lanes): Lanes asks agent-runtime for an agent sandbox for a claim",
  },
  {
    name: "persistence",
    ticketNumber: 9380,
    title:
      "feat(lanes): Lanes has its app record and database claim on kore-local",
  },
  {
    name: "undercurrent-result",
    ticketNumber: 9381,
    title:
      "feat(agent-runtime): register each agent sandbox in Undercurrent and send its state",
  },
  {
    name: "second-ticket",
    ticketNumber: 9538,
    title:
      "feat(lanes): a new issue enters the queue with no session, and the queue names each missing label",
  },
];

export interface ProofResult {
  verdict: "proof" | "not a proof";
  steps: StepResult[];
  exitCode: number;
}

export interface StepResult {
  name: string;
  ticketNumber: number;
  title: string;
  status: "passed" | "failed" | "fake";
  message: string;
}

export async function runProof(
  steps: ProofStep[],
  options?: { allowFakes?: boolean },
): Promise<ProofResult> {
  const stepResults: StepResult[] = [];
  let hasRealSteps = false;
  let allRealPassed = true;

  for (const step of steps) {
    if (step.real) {
      hasRealSteps = true;
      try {
        await step.real();
        stepResults.push({
          name: step.name,
          ticketNumber: step.ticketNumber,
          title: step.title,
          status: "passed",
          message: `${step.name} passed`,
        });
      } catch (error) {
        allRealPassed = false;
        stepResults.push({
          name: step.name,
          ticketNumber: step.ticketNumber,
          title: step.title,
          status: "failed",
          message: `${step.name} failed: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    } else {
      stepResults.push({
        name: step.name,
        ticketNumber: step.ticketNumber,
        title: step.title,
        status: "fake",
        message: `FAKE: ${step.name}, waits for ${step.title} (https://github.com/corekraft/kore/issues/${step.ticketNumber}), nothing examined`,
      });
    }
  }

  const isProof =
    hasRealSteps &&
    allRealPassed &&
    !stepResults.some((s) => s.status === "fake");
  const verdict: "proof" | "not a proof" = isProof ? "proof" : "not a proof";

  let exitCode = 1;
  if (verdict === "proof") {
    exitCode = 0;
  } else if (options?.allowFakes && allRealPassed) {
    exitCode = 0;
  }

  return {
    verdict,
    steps: stepResults,
    exitCode,
  };
}

export function formatProofResult(result: ProofResult): string {
  const lines: string[] = [];
  lines.push(`Verdict: ${result.verdict}`);
  lines.push("");
  for (const step of result.steps) {
    lines.push(step.message);
  }
  lines.push("");
  lines.push(`Exit code: ${result.exitCode}`);
  return lines.join("\n");
}
