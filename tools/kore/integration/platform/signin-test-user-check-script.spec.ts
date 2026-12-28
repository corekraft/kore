import { describe, expect, it } from "vitest";
import {
  checkScriptOf,
  renderSignin,
  runCheck,
  timeout,
} from "./signin-test-user-support.js";

const refusalExpected = ["--set", "expectWriteRefusal=true"];

function indexOfCall(calls: string[], pattern: RegExp): number {
  return calls.findIndex((call) => pattern.test(call));
}

describe("the sign-in test user check: the write probe, run with a stub curl", () => {
  it(
    "passes when the write probe is refused with HTTP 403, and checks the second sign-in after the clean-up",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { writeCode: 403 });
      expect(result.status).toBe(0);
      expect(result.output).toContain("write refusal: HTTP 403");
      expect(result.output).toContain(
        "the User and the password Secret are deleted",
      );
      expect(result.output).toContain(
        "second sign-in: the login page refused the deleted user, and no session exists",
      );
    },
    timeout,
  );

  it(
    "sends the write probe after the first sign-in and before the User is deleted",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { writeCode: 403 });
      const firstSignIn = indexOfCall(result.calls, /redirect_url/);
      const probe = indexOfCall(result.calls, /\/api\/tiles/);
      const deleteUser = indexOfCall(
        result.calls,
        /-X DELETE.*\/users\/signin-check-proof/,
      );
      expect(firstSignIn).toBeGreaterThan(-1);
      expect(probe).toBeGreaterThan(firstSignIn);
      expect(deleteUser).toBeGreaterThan(probe);
    },
    timeout,
  );

  it(
    "sends one write to the tiles API with the session cookie, the write header and an empty body",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { writeCode: 403 });
      const probes = result.calls.filter((call) => call.includes("/api/tiles"));
      expect(probes).toHaveLength(1);
      expect(probes[0]).toMatch(/-X POST/);
      expect(probes[0]).toMatch(/X-Undercurrent-Write: 1/);
      expect(probes[0]).toMatch(/--data-binary \{\}/);
      expect(probes[0]).toMatch(/-b \S*jar\.first/);
    },
    timeout,
  );

  it(
    "fails with its fix when the write probe is not refused with 403, and deletes its User and Secret on the way out",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { writeCode: 201 });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "FAIL write refusal: HTTP 201, not 403. To fix: turn on undercurrent.signin-test-read-only in this environment, since a sign-in test user must get 403 on a write.",
      );
      expect(
        result.calls.some(
          (call) =>
            call.includes("-X DELETE") &&
            call.includes("/users/signin-check-proof"),
        ),
      ).toBe(true);
      expect(
        result.calls.some(
          (call) =>
            call.includes("-X DELETE") &&
            call.includes("/secrets/signin-test-password"),
        ),
      ).toBe(true);
    },
    timeout,
  );

  it(
    "prints the write status and checks nothing when the local environment does not expect a refusal",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { writeCode: 201 });
      expect(result.status).toBe(0);
      expect(result.output).toContain("write refusal: HTTP 201, not checked");
    },
    timeout,
  );
});

describe("the sign-in test user check: the cockpit snapshot and the refusal setting", () => {
  it(
    "fails with its fix when the cockpit snapshot does not answer 200",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { snapshotCode: 503 });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "cockpit snapshot answered HTTP 503. To fix: turn on undercurrent.cockpit-snapshot in this environment, then read the log of the Undercurrent BFF.",
      );
    },
    timeout,
  );

  it(
    "renders the local environment's refusal setting, false, into the check",
    async () => {
      expect(checkScriptOf(await renderSignin())).toMatch(
        /EXPECT_WRITE_REFUSAL="false"/,
      );
    },
    timeout,
  );

  it(
    "renders the refusal setting as true when the values set it true",
    async () => {
      expect(checkScriptOf(await renderSignin(refusalExpected))).toMatch(
        /EXPECT_WRITE_REFUSAL="true"/,
      );
    },
    timeout,
  );

  it(
    "renders the cockpit snapshot of the local environment into the check",
    async () => {
      expect(checkScriptOf(await renderSignin())).toMatch(
        /SNAPSHOT="https:\/\/undercurrent\.canary\.kore\.internal\/api\/cockpit\/snapshot"/,
      );
    },
    timeout,
  );
});
