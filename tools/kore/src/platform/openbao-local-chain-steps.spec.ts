import { describe, expect, test } from "vitest";
import {
  chainSteps,
  describeSteps,
  stepKey,
  type ChainAction,
} from "./openbao-local-chain-steps.js";

describe("chainSteps: the chain with the three stacks", () => {
  test("lists ten steps, numbered in order, from the first login to the second close", () => {
    expect(chainSteps.map((step) => step.number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(chainSteps.map((step) => step.name)).toEqual([
      "install-and-login-then-open",
      "apply-with-wrong-cluster-name",
      "pause-then-open",
      "prepare-then-close",
      "open-then-apply",
      "read-back-first-start",
      "write-made-up-values",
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
      "read-first-start",
      "write-made-up-values",
      "restart",
    ];
    for (const step of chainSteps) {
      expect(known).toContain(step.action);
    }
  });
});

describe("chainSteps: where the reads sit and what each step expects", () => {
  test("reads the first start after the stacks and before the first made-up write", () => {
    const names = chainSteps.map((step) => step.name);
    const stacks = names.indexOf("open-then-apply");
    const reads = names.indexOf("read-back-first-start");
    const written = names.indexOf("write-made-up-values");

    expect(reads).toBeGreaterThan(stacks);
    expect(reads).toBeLessThan(written);
    expect(chainSteps[reads]?.action).toBe("read-first-start");
  });

  test("writes the made-up values after the made-up role stack and before the first close", () => {
    const names = chainSteps.map((step) => step.name);
    const written = names.indexOf("write-made-up-values");
    const stacks = names.indexOf("open-then-apply");
    const close = names.indexOf("close-with-names-made");

    expect(written).toBeGreaterThan(stacks);
    expect(written).toBeLessThan(close);
    expect(chainSteps[written]?.action).toBe("write-made-up-values");
  });

  test("expects the prepared close to pause, the reads to read, the made-up write to be written, the close after the names to remove the login, and the second close to find it gone", () => {
    const expected = chainSteps.map((step) => step.expect);

    expect(expected.slice(3)).toEqual([
      "paused",
      "applied",
      "read",
      "written",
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

  test("keys each step by its name, so a step added before another does not move its key, and the two closes do not share a key", () => {
    const closes = chainSteps.filter((step) => step.action === "close");

    expect(chainSteps.map(stepKey)).toEqual(
      chainSteps.map((step) => step.name),
    );
    expect(closes).toHaveLength(2);
    expect(new Set(closes.map(stepKey)).size).toBe(2);
  });

  test("describes each step with its action and its expected result, and its note when it has one", () => {
    const lines = describeSteps(chainSteps);

    expect(lines).toHaveLength(10);
    expect(lines[3]).toContain(
      "step 4 prepare-then-close: prepare-close, expected result paused. This step first applies openbao-vault",
    );
    expect(lines[5]).toBe(
      "step 6 read-back-first-start: read-first-start, expected result read",
    );
    expect(lines[6]).toBe(
      "step 7 write-made-up-values: write-made-up-values, expected result written",
    );
    expect(lines[8]).toBe(
      "step 9 close-with-names-made: close, expected result removed",
    );
  });
});
