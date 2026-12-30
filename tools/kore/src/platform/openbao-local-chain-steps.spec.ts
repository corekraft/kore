import { describe, expect, test } from "vitest";
import {
  chainSteps,
  describeSteps,
  stepKey,
  type ChainAction,
} from "./openbao-local-chain-steps.js";

describe("chainSteps: the chain with the three stacks", () => {
  test("lists eight steps, numbered in order, from the first login to the second close", () => {
    expect(chainSteps.map((step) => step.number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
    expect(chainSteps.map((step) => step.name)).toEqual([
      "install-and-login-then-open",
      "apply-with-wrong-cluster-name",
      "pause-then-open",
      "prepare-then-close",
      "open-then-apply",
      "restart-openbao",
      "close-with-names-made",
      "close-again",
    ]);
  });

  test("gives each step an action the chain knows", () => {
    const known: ChainAction[] = [
      "install-login-open",
      "apply-wrong-name",
      "pause-open",
      "prepare-close",
      "close",
      "open-apply-stacks",
      "restart",
    ];
    for (const step of chainSteps) {
      expect(known).toContain(step.action);
    }
  });

  test("expects the prepared close to pause, the close after the names to remove the login, and the second close to find it gone", () => {
    const expected = chainSteps.map((step) => step.expect);

    expect(expected.slice(3)).toEqual([
      "paused",
      "applied",
      "restarted",
      "removed",
      "not proved",
    ]);
  });

  test("says in the step text what the preparation makes before the close", () => {
    const prepared = chainSteps.find((step) => step.number === 4);

    expect(prepared?.note).toContain("applies openbao-vault");
    expect(prepared?.note).toContain("credential-provider stack");
  });

  test("keys each step by its number and name, so the two closes do not share a key", () => {
    const closes = chainSteps.filter((step) => step.action === "close");

    expect(closes).toHaveLength(2);
    expect(new Set(closes.map(stepKey)).size).toBe(2);
  });

  test("describes each step with its action and its expected result, and its note when it has one", () => {
    const lines = describeSteps(chainSteps);

    expect(lines).toHaveLength(8);
    expect(lines[3]).toContain(
      "step 4 prepare-then-close: prepare-close, expected result paused. This step first applies openbao-vault",
    );
    expect(lines[6]).toBe(
      "step 7 close-with-names-made: close, expected result removed",
    );
  });
});
