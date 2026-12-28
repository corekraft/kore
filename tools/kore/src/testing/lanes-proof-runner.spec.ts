import { describe, it, expect } from "vitest";
import {
  runProof,
  formatProofResult,
  LANES_PROOF_STEPS,
  type ProofStep,
} from "./lanes-proof-runner.js";

function validateQueueOrdering(): Promise<void> {
  return new Promise((resolve, reject) => {
    const answer = 200;
    if (answer !== 200) {
      reject(new Error("expected 200"));
    } else {
      resolve();
    }
  });
}

function validateClaimRefusal(): Promise<void> {
  return new Promise((resolve, reject) => {
    const answer = "not-your-turn";
    if (answer !== "not-your-turn") {
      reject(new Error("expected not-your-turn"));
    } else {
      resolve();
    }
  });
}

function validateWithError(): Promise<void> {
  return Promise.reject(new Error("connection refused"));
}

describe("lanes proof runner proof case", () => {
  it("verdict is proof when all steps are real and pass", async () => {
    const steps: ProofStep[] = [
      {
        name: "queue-ordering",
        ticketNumber: 7482,
        real: validateQueueOrdering,
      },
      {
        name: "claim-refusal",
        ticketNumber: 7484,
        real: validateClaimRefusal,
      },
    ];

    const result = await runProof(steps);

    expect(result.verdict).toBe("proof");
    expect(result.exitCode).toBe(0);
    expect(result.steps).toHaveLength(2);
    expect(result.steps[0]!.status).toBe("passed");
    expect(result.steps[1]!.status).toBe("passed");
  });
});

describe("lanes proof runner failed step", () => {
  it("verdict is not a proof when a real step fails", async () => {
    const steps: ProofStep[] = [
      {
        name: "queue-ordering",
        ticketNumber: 7482,
        real: validateQueueOrdering,
      },
      {
        name: "claim-fails",
        ticketNumber: 7484,
        real: validateWithError,
      },
    ];

    const result = await runProof(steps);

    expect(result.verdict).toBe("not a proof");
    expect(result.exitCode).toBe(1);
    expect(result.steps).toHaveLength(2);
    expect(result.steps[0]!.status).toBe("passed");
    expect(result.steps[1]!.status).toBe("failed");
    expect(result.steps[1]!.message).toContain("connection refused");
  });
});

describe("lanes proof runner fake step", () => {
  it("verdict is not a proof when a step is fake", async () => {
    const steps: ProofStep[] = [
      {
        name: "queue-ordering",
        ticketNumber: 7482,
        real: validateQueueOrdering,
      },
      {
        name: "sandbox-creation",
        ticketNumber: 9379,
      },
    ];

    const result = await runProof(steps);

    expect(result.verdict).toBe("not a proof");
    expect(result.exitCode).toBe(1);
    expect(result.steps).toHaveLength(2);
    expect(result.steps[0]!.status).toBe("passed");
    expect(result.steps[1]!.status).toBe("fake");
    expect(result.steps[1]!.message).toContain("FAKE");
    expect(result.steps[1]!.message).toContain("waits for ticket 9379");
  });

  it("exit code is 0 with allowFakes when only fakes exist", async () => {
    const steps: ProofStep[] = [
      {
        name: "sandbox-creation",
        ticketNumber: 9379,
      },
      {
        name: "persistence",
        ticketNumber: 9380,
      },
    ];

    const result = await runProof(steps, { allowFakes: true });

    expect(result.verdict).toBe("not a proof");
    expect(result.exitCode).toBe(0);
    expect(result.steps).toHaveLength(2);
    expect(result.steps[0]!.status).toBe("fake");
    expect(result.steps[1]!.status).toBe("fake");
  });

  it("formats proof result correctly", async () => {
    const steps: ProofStep[] = [
      {
        name: "queue-ordering",
        ticketNumber: 7482,
        real: validateQueueOrdering,
      },
      {
        name: "sandbox-creation",
        ticketNumber: 9379,
      },
    ];

    const result = await runProof(steps);
    const formatted = formatProofResult(result);

    expect(formatted).toContain("Verdict: not a proof");
    expect(formatted).toContain("queue-ordering passed");
    expect(formatted).toContain("FAKE: sandbox-creation");
    expect(formatted).toContain("Exit code: 1");
  });
});

describe("LANES_PROOF_STEPS", () => {
  it("runs with not a proof verdict and exit code 1", async () => {
    const result = await runProof(LANES_PROOF_STEPS);

    expect(result.verdict).toBe("not a proof");
    expect(result.exitCode).toBe(1);
    expect(result.steps).toHaveLength(6);
    for (const step of result.steps) {
      expect(step.status).toBe("fake");
    }
  });
});
