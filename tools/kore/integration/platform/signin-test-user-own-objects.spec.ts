import { describe, expect, it } from "vitest";
import {
  checkScriptOf,
  renderSignin,
  timeout,
} from "./signin-test-user-support.js";
import { runCheck } from "./signin-test-user-check-support.js";

describe("the sign-in test user check: another run of the check", () => {
  it(
    "sends no DELETE and no create when the User and the Secret of another run already exist, and stops",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, {
        existingUser: true,
        existingSecret: true,
        userCreate: 201,
      });
      expect(result.status).not.toBe(0);
      expect(result.output).toMatch(/another sign-in check still holds/);
      expect(result.calls.filter((call) => call.includes("-X DELETE"))).toEqual(
        [],
      );
      expect(result.calls.filter((call) => call.includes("-X POST"))).toEqual(
        [],
      );
    },
    timeout,
  );

  it(
    "deletes only its own Secret when the User create answers 409, and never the User",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { userCreate: 409 });
      expect(result.status).not.toBe(0);
      expect(result.output).toMatch(/the User was not created, HTTP 409/);
      const deletes = result.calls.filter((call) => call.includes("-X DELETE"));
      expect(deletes.length).toBeGreaterThan(0);
      for (const call of deletes) {
        expect(call).toContain("/secrets/signin-test-password");
      }
      expect(deletes.some((call) => call.includes("/users/"))).toBe(false);
    },
    timeout,
  );

  it(
    "exits 0 and prints the deleted line when no other run's User or Secret exists, which is the status the two stop cases must not reach",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, {});
      expect(result.status).toBe(0);
      expect(result.output).toContain(
        "the User and the password Secret are deleted",
      );
    },
    timeout,
  );
});
