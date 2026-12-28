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
    "names the read-only flag as the fix when the write probe gets 400, because that answer comes after the read-only check",
    async () => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { writeCode: 400 });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "FAIL write refusal: HTTP 400, not 403. To fix: turn on undercurrent.signin-test-read-only in this environment, since a sign-in test user must get 403 on a write.",
      );
    },
    timeout,
  );

  it.each([401, 500])(
    "names no flag, and says the probe proved nothing, when the write probe gets HTTP %i",
    async (code) => {
      const script = checkScriptOf(await renderSignin(refusalExpected));
      const result = runCheck(script, { writeCode: code });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        `FAIL write refusal: HTTP ${code}, so the probe proved nothing. To fix: check the Undercurrent BFF route for the tile write and its log, then sync again.`,
      );
      expect(result.output).not.toContain(
        "turn on undercurrent.signin-test-read-only",
      );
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

describe("the sign-in test user check: the second sign-in after the delete", () => {
  it(
    "passes when the login page refuses the deleted User, and no session exists",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { secondSignIn: "refused" });
      expect(result.status).toBe(0);
      expect(result.output).toContain(
        "second sign-in: the login page refused the deleted user, and no session exists",
      );
    },
    timeout,
  );

  it(
    "fails when the second sign-in gets a session, and never says that no session exists",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { secondSignIn: "succeeds" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "second sign-in: a session exists, which must not happen",
      );
      expect(result.output).not.toContain("no session exists");
    },
    timeout,
  );

  it(
    "fails when the second sign-in is answered with a redirect, and never says that no session exists",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { secondSignIn: "redirects" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "second sign-in: the form did not answer with the login page, HTTP 302",
      );
      expect(result.output).not.toContain("no session exists");
    },
    timeout,
  );
});

describe("the sign-in test user check: the cockpit snapshot and the refusal setting", () => {
  it(
    "names the cockpit flag as the fix when the snapshot answers 404, which the route returns with the flag off",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { snapshotCode: 404 });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "cockpit snapshot answered HTTP 404. To fix: turn on undercurrent.cockpit-snapshot in this environment, then read the log of the Undercurrent BFF.",
      );
    },
    timeout,
  );

  it(
    "names no flag, and sends the reader to the route and its log, when the snapshot answers 503",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const result = runCheck(script, { snapshotCode: 503 });
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "cockpit snapshot answered HTTP 503. To fix: check the route /api/cockpit/snapshot in the Undercurrent BFF, read its log, then sync again.",
      );
      expect(result.output).not.toContain("undercurrent.cockpit-snapshot");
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
