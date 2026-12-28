import { describe, expect, it } from "vitest";
import { renderSignin, timeout } from "./signin-test-user-support.js";
import { runSweep, sweepScriptOf } from "./signin-test-user-sweep-support.js";

const secretGone = "the password Secret signin-test-password is gone";

describe("the sign-in test user sweeper: each delete reads its exit status", () => {
  it(
    "says a User is removed only after kubectl deletes it, prints the Secret gone line after its delete, and then deletes the password Secret",
    async () => {
      const script = sweepScriptOf(await renderSignin());
      const result = runSweep(script);
      expect(result.status).toBe(0);
      expect(result.output).toContain("removed signin-check-proof");
      expect(result.output).toContain(secretGone);
      expect(result.calls.some((call) => call.includes("delete secret"))).toBe(
        true,
      );
    },
    timeout,
  );

  it(
    "stops the User's removal with its exit status and the fix, and still tries the Secret",
    async () => {
      const script = sweepScriptOf(await renderSignin());
      const result = runSweep(script, { userDeleteRc: 1 });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "could not remove signin-check-proof, kubectl exit 1. To fix: check that the Role signin-test-sweeper may delete users, then sync again.",
      );
      expect(result.output).not.toContain("removed signin-check-proof");
      expect(result.calls.some((call) => call.includes("delete secret"))).toBe(
        true,
      );
    },
    timeout,
  );

  it(
    "stops the Secret's removal with its exit status and the fix, and does not print the Secret gone line that the success run prints",
    async () => {
      const script = sweepScriptOf(await renderSignin());
      const result = runSweep(script, { secretDeleteRc: 1 });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "could not remove the password Secret signin-test-password, kubectl exit 1. To fix: check that the Role signin-test-sweeper may delete the Secret by name, then sync again.",
      );
      expect(result.output).not.toContain(secretGone);
    },
    timeout,
  );
});

describe("the sign-in test user sweeper: with no User left", () => {
  it(
    "with no User left, prints the Secret gone line after its delete succeeds",
    async () => {
      const script = sweepScriptOf(await renderSignin());
      const result = runSweep(script, { noUsers: true });
      expect(result.status).toBe(0);
      expect(result.output).toContain(
        "no User remains; trying to remove the password Secret if one is left",
      );
      expect(result.output).toContain(secretGone);
    },
    timeout,
  );

  it(
    "with no User left, stops the Secret's removal with its exit status and the fix, and does not print the Secret gone line",
    async () => {
      const script = sweepScriptOf(await renderSignin());
      const result = runSweep(script, { noUsers: true, secretDeleteRc: 1 });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "could not remove the password Secret signin-test-password, kubectl exit 1. To fix: check that the Role signin-test-sweeper may delete the Secret by name, then sync again.",
      );
      expect(result.output).not.toContain(secretGone);
    },
    timeout,
  );
});
