import { describe, expect, test } from "vitest";
import {
  chainSteps,
  describeSteps,
  stepKey,
  type ChainAction,
} from "./openbao-local-chain-steps.js";

describe("chainSteps: the chain as the repository stands", () => {
  test("lists seven steps, numbered in order, from the first login to the last close", () => {
    expect(chainSteps.map((step) => step.number)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(chainSteps.map((step) => step.name)).toEqual([
      "install-and-login-then-open",
      "apply-with-wrong-cluster-name",
      "pause-then-open",
      "close-before-the-stack",
      "open-then-apply",
      "restart-openbao",
      "close-with-names-missing",
    ]);
  });

  test("gives each step an action the chain knows", () => {
    const known: ChainAction[] = [
      "install-login-open",
      "apply-wrong-name",
      "pause-open",
      "close",
      "open-apply",
      "restart",
    ];
    for (const step of chainSteps) {
      expect(known).toContain(step.action);
    }
  });

  test("expects both closes to give not proved, because no role is made on kore-local", () => {
    const closes = chainSteps.filter((step) => step.action === "close");

    expect(closes.map((step) => step.expect)).toEqual([
      "not proved",
      "not proved",
    ]);
  });

  test("says in the step text why both closes expect not proved", () => {
    const closes = chainSteps.filter((step) => step.action === "close");

    for (const step of closes) {
      expect(step.note).toContain("kore-credential-provider on kore-local");
    }
  });

  test("keys each step by its number and name, so the two closes do not share a key", () => {
    const closes = chainSteps.filter((step) => step.action === "close");

    expect(new Set(closes.map(stepKey)).size).toBe(2);
  });

  test("describes a step with its note after its action and expected result", () => {
    const lines = describeSteps(chainSteps);

    expect(lines).toHaveLength(7);
    expect(lines[3]).toBe(
      "step 4 close-before-the-stack: close, expected result not proved. Nothing makes the role kore-credential-provider on kore-local in this chain, so the ordinary login fails, and close answers not proved.",
    );
    expect(lines[0]).toBe(
      "step 1 install-and-login-then-open: install-login-open, expected result open",
    );
  });
});
