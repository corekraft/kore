import { describe, expect, it } from "vitest";
import {
  checkScriptOf,
  renderSignin,
  timeout,
} from "./signin-test-user-support.js";
import { runCheck } from "./signin-test-user-check-support.js";

const refusalExpected = ["--set", "expectWriteRefusal=true"];

function readsOf(calls: string[], path: string): string[] {
  return calls.filter(
    (call) => call.includes(path) && !call.includes("-X DELETE"),
  );
}

describe("the sign-in test user check: an earlier run's objects that cannot be read", () => {
  it(
    "stops at once, with the User, its HTTP 403 and the fix, when the test User answers 403 and does not wait",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { userReadCode: "403" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "the test User of an earlier run could not be read, HTTP 403; this run stopped and deleted nothing. To fix: check that the Role signin-test-job may get users, and that the API server answers, then sync again.",
      );
      expect(result.output).not.toContain("another sign-in check still holds");
      expect(readsOf(result.calls, "/users/signin-check-proof")).toHaveLength(
        1,
      );
      expect(result.calls.filter((call) => call.includes("-X POST"))).toEqual(
        [],
      );
    },
    timeout,
  );

  it(
    "stops at once, with the User, its HTTP 000 and the fix, when the test User answers 000 with no connection",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { userReadCode: "000" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "the test User of an earlier run could not be read, HTTP 000; this run stopped and deleted nothing.",
      );
      expect(readsOf(result.calls, "/users/signin-check-proof")).toHaveLength(
        1,
      );
    },
    timeout,
  );

  it(
    "stops at once, with the Secret, its HTTP 500 and the fix, when the password Secret answers 500",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { secretReadCode: "500" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "the password Secret of an earlier run could not be read, HTTP 500; this run stopped and deleted nothing. To fix: check that the Role signin-test-job may get secrets by name, and that the API server answers, then sync again.",
      );
      expect(
        readsOf(result.calls, "/secrets/signin-test-password"),
      ).toHaveLength(1);
    },
    timeout,
  );
});

describe("the sign-in test user check: the Ready wait and the wait after the delete", () => {
  it(
    "stops at once, with the User, its HTTP 403 and the fix, when the User this run made answers 403 while it waits for Ready, and the clean-up still deletes the User and the Secret",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { userReadAfterCreate: "403" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "the test User could not be read for its Ready condition, HTTP 403; this run stopped and deletes the User and the password Secret it made. To fix: check that the Role signin-test-job may get users, and that the API server answers, then sync again.",
      );
      expect(result.output).not.toContain("the User did not become Ready");
      expect(readsOf(result.calls, "/users/signin-check-proof")).toHaveLength(
        2,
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
    "stops at once, with the User and HTTP 000, when the User this run made answers 000 while it waits for Ready",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { userReadAfterCreate: "000" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "the test User could not be read for its Ready condition, HTTP 000;",
      );
      expect(result.output).not.toContain("the User did not become Ready");
    },
    timeout,
  );
});

describe("the sign-in test user check: the clean-up after a User that answers 500", () => {
  it(
    "stops at once, with the User and HTTP 500, when the User answers 500 after its delete, and the clean-up still deletes the Secret this run made",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { userReadAfterDelete: "500" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "the test User could not be read after its delete, HTTP 500; this run stopped and deletes what it made. To fix: check that the Role signin-test-job may get users, and that the API server answers, then sync again.",
      );
      expect(result.output).not.toContain("the User is not gone");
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
    "keeps the successful sign-in path: a User that is Ready and then gone passes the clean-up with exit 0",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { writeCode: 403 });
      expect(result.status).toBe(0);
      expect(result.output).toContain("first sign-in: signed in");
      expect(result.output).toContain(
        "the User and the password Secret are deleted",
      );
    },
    timeout,
  );
});

describe("the sign-in test user check: the lines that name a wait that ran out", () => {
  it(
    "stops after its wait with the fix when another run still holds the User, and prints the still-holds line",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { existingUser: true });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "another sign-in check still holds the test User or its password Secret; this run stopped and deleted nothing.",
      );
    },
    timeout,
  );

  it(
    "stops after its wait with the fix when the User this run made never becomes Ready, and prints the Ready line",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { userReadAfterCreate: "200" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "the User did not become Ready; this run stopped and deletes the User and the password Secret it made.",
      );
      expect(
        result.calls.some(
          (call) =>
            call.includes("-X DELETE") &&
            call.includes("/users/signin-check-proof"),
        ),
      ).toBe(true);
    },
    timeout,
  );

  it(
    "stops after its wait with the fix when the User is still there after its delete, and prints the not-gone line",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { userReadAfterDelete: "200" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "the User is not gone after its delete; this run stopped and deletes what it made.",
      );
    },
    timeout,
  );
});
