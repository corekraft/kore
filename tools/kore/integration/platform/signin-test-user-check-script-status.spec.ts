import { describe, expect, it } from "vitest";
import {
  checkScriptOf,
  renderSignin,
  timeout,
} from "./signin-test-user-support.js";
import { runCheck } from "./signin-test-user-check-support.js";

const refusalExpected = ["--set", "expectWriteRefusal=true"];

describe("the sign-in test user check: every call reads its status code", () => {
  it(
    "stops with the login page's HTTP 500 and the fix, before any sign-in is made",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { loginPageCode: "500" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "the login page answered HTTP 500, not 200. To fix: check the Keycloak login page that the Undercurrent sign-in redirects to, and that the Keycloak host answers, then sync again.",
      );
      expect(result.output).not.toContain("first sign-in: signed in");
    },
    timeout,
  );

  it(
    "stops with the callback's HTTP 500 and the fix, before the signed-in check",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { callbackCode: "500" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "first sign-in: the callback answered HTTP 500, not 200. To fix: check the Undercurrent sign-in route that the Keycloak redirect calls, then sync again.",
      );
      expect(result.output).not.toContain("first sign-in: signed in");
    },
    timeout,
  );

  it(
    "stops at the first signed-in check when it answers HTTP 500, because a status other than 200 proves nothing",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { whoamiBeforeCode: "500" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "the signed-in check answered HTTP 500, not 200, so it proves nothing. To fix: check that the Undercurrent whoami route answers 200, then sync again.",
      );
      expect(result.output).not.toContain("first sign-in: signed in");
    },
    timeout,
  );
});

describe("the sign-in test user check: the signed-in checks and the availability read their status codes", () => {
  it(
    "does not pass the second sign-in when its signed-in check answers HTTP 500, because no status 200 proves the session is gone",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { whoamiAfterCode: "500" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "the signed-in check answered HTTP 500, not 200, so it proves nothing.",
      );
      expect(result.output).not.toContain(
        "the login page refused the deleted user",
      );
    },
    timeout,
  );

  it(
    "reports the availability call's HTTP 500 with its fix, and still ends with the second sign-in",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { availabilityCode: "500" });
      expect(result.status).toBe(0);
      expect(result.output).toContain(
        "cockpit availability answered HTTP 500. To fix: read the log of the Undercurrent BFF for the availability call, then sync again.",
      );
    },
    timeout,
  );
});

describe("the sign-in test user check: the User and the Secret read their status codes", () => {
  it(
    "stops with the User's HTTP 500 and the fix when the delete of the User is refused, and the clean-up reports its own HTTP 500",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { userDeleteCode: "500" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "the test User could not be deleted, HTTP 500; this run stopped and deletes what it made at the end. To fix: check that the Role signin-test-job may delete users, then sync again.",
      );
      expect(result.output).toContain(
        "the test User was not deleted at the end of this run, HTTP 500.",
      );
      expect(result.output).not.toContain(
        "the User and the password Secret are deleted",
      );
    },
    timeout,
  );

  it(
    "stops with the Secret's HTTP 500 and the fix, does not claim the deletion, and the clean-up tries the Secret again",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { secretDeleteCode: "500" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "the password Secret could not be deleted, HTTP 500; this run stopped and deletes the Secret it made at the end. To fix: check that the Role signin-test-job may delete the Secret by name, then sync again.",
      );
      expect(result.output).not.toContain(
        "the User and the password Secret are deleted",
      );
      expect(
        result.calls.filter(
          (call) =>
            call.includes("-X DELETE") &&
            call.includes("/secrets/signin-test-password"),
        ),
      ).toHaveLength(2);
    },
    timeout,
  );
});

describe("the sign-in test user check: the cockpit snapshot is read only by the scheduled job", () => {
  it(
    "reads no cockpit snapshot and says nothing about one when CHECK_SNAPSHOT is false, as in the Sync hook",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { writeCode: 403, checkSnapshot: false });
      expect(result.status).toBe(0);
      expect(
        result.calls.some((call) => call.includes("/api/cockpit/snapshot")),
      ).toBe(false);
      expect(result.output).not.toContain("cockpit snapshot");
    },
    timeout,
  );

  it(
    "reads the cockpit snapshot and prints its line when CHECK_SNAPSHOT is true, as in the scheduled job",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { writeCode: 403, checkSnapshot: true });
      expect(result.status).toBe(0);
      expect(
        result.calls.some((call) => call.includes("/api/cockpit/snapshot")),
      ).toBe(true);
      expect(result.output).toContain("cockpit snapshot: read");
    },
    timeout,
  );
});
