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
        title: "feat(lanes): the envoy of a product orders its queue",
        real: validateQueueOrdering,
      },
      {
        name: "claim-refusal",
        ticketNumber: 7484,
        title:
          "feat(lanes): the next claim for one sandbox, or a refusal that names the product that is next",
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
        title: "feat(lanes): the envoy of a product orders its queue",
        real: validateQueueOrdering,
      },
      {
        name: "claim-fails",
        ticketNumber: 7484,
        title:
          "feat(lanes): the next claim for one sandbox, or a refusal that names the product that is next",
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
        title: "feat(lanes): the envoy of a product orders its queue",
        real: validateQueueOrdering,
      },
      {
        name: "sandbox-creation",
        ticketNumber: 9379,
        title:
          "feat(lanes): Lanes asks agent-runtime for an agent sandbox for a claim",
      },
    ];

    const result = await runProof(steps);

    expect(result.verdict).toBe("not a proof");
    expect(result.exitCode).toBe(1);
    expect(result.steps).toHaveLength(2);
    expect(result.steps[0]!.status).toBe("passed");
    expect(result.steps[1]!.status).toBe("fake");
    expect(result.steps[1]!.message).toContain("FAKE");
    expect(result.steps[1]!.message).toContain(
      "waits for feat(lanes): Lanes asks agent-runtime for an agent sandbox for a claim (https://github.com/corekraft/kore/issues/9379)",
    );
  });

  it("exit code is 0 with allowFakes when only fakes exist", async () => {
    const steps: ProofStep[] = [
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
    ];

    const result = await runProof(steps, { allowFakes: true });

    expect(result.verdict).toBe("not a proof");
    expect(result.exitCode).toBe(0);
    expect(result.steps).toHaveLength(2);
    expect(result.steps[0]!.status).toBe("fake");
    expect(result.steps[1]!.status).toBe("fake");
  });
});

describe("lanes proof runner allowFakes with real step failure", () => {
  it("exit code is 1 with allowFakes when a real step fails", async () => {
    const steps: ProofStep[] = [
      {
        name: "queue-ordering",
        ticketNumber: 7482,
        title: "feat(lanes): the envoy of a product orders its queue",
        real: validateWithError,
      },
      {
        name: "sandbox-creation",
        ticketNumber: 9379,
        title:
          "feat(lanes): Lanes asks agent-runtime for an agent sandbox for a claim",
      },
    ];

    const result = await runProof(steps, { allowFakes: true });

    expect(result.verdict).toBe("not a proof");
    expect(result.exitCode).toBe(1);
    expect(result.steps).toHaveLength(2);
    expect(result.steps[0]!.status).toBe("failed");
    expect(result.steps[1]!.status).toBe("fake");
  });
});

describe("lanes proof runner result formatting", () => {
  it("the report shows the verdict, each passed step, each fake step and the exit code", async () => {
    const steps: ProofStep[] = [
      {
        name: "queue-ordering",
        ticketNumber: 7482,
        title: "feat(lanes): the envoy of a product orders its queue",
        real: validateQueueOrdering,
      },
      {
        name: "sandbox-creation",
        ticketNumber: 9379,
        title:
          "feat(lanes): Lanes asks agent-runtime for an agent sandbox for a claim",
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
