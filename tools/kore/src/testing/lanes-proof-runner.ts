export interface ProofStep {
  name: string;
  ticketNumber: number;
  real?: () => Promise<void>;
}

export const LANES_PROOF_STEPS: ProofStep[] = [
  {
    name: "queue-ordering",
    ticketNumber: 7482,
  },
  {
    name: "claim-refusal",
    ticketNumber: 7484,
  },
  {
    name: "sandbox-creation",
    ticketNumber: 9379,
  },
  {
    name: "persistence",
    ticketNumber: 9380,
  },
  {
    name: "undercurrent-result",
    ticketNumber: 9381,
  },
  {
    name: "second-ticket",
    ticketNumber: 9538,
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
          status: "passed",
          message: `${step.name} passed`,
        });
      } catch (error) {
        allRealPassed = false;
        stepResults.push({
          name: step.name,
          ticketNumber: step.ticketNumber,
          status: "failed",
          message: `${step.name} failed: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    } else {
      stepResults.push({
        name: step.name,
        ticketNumber: step.ticketNumber,
        status: "fake",
        message: `FAKE: ${step.name}, waits for ticket ${step.ticketNumber}, nothing examined`,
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
  } else if (options?.allowFakes) {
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
