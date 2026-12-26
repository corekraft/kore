import { describe, expect, test } from "vitest";
import { nextStepFor, readWorkState, refusalFor } from "./ticket-work-reply.js";

describe("readWorkState", () => {
  test("reads the state, the code and the digest of a reply with no code, and no next step", () => {
    expect(
      readWorkState(
        { ticket: 1234, state: "working", code: null, digest: null },
        1234,
      ),
    ).toEqual({ ticket: 1234, state: "working", code: null, digest: null });
  });

  test("gives the next step of the code that a failed state names", () => {
    expect(
      readWorkState(
        { ticket: 1234, state: "failed", code: "WORK_LOST", digest: null },
        1234,
      ),
    ).toMatchObject({
      state: "failed",
      code: "WORK_LOST",
      next: expect.stringContaining("lost"),
    });
  });

  test("refuses a reply that names no state, and names the field", () => {
    expect(() => readWorkState({ ticket: 1234 }, 1234)).toThrow(
      /names no state.*state/,
    );
  });

  test("refuses a reply for another ticket than the one asked for", () => {
    expect(() =>
      readWorkState(
        { ticket: 99, state: "working", code: null, digest: null },
        1234,
      ),
    ).toThrow(/for ticket 99, not 1234/);
  });
});

describe("refusalFor", () => {
  test.each([
    ["WORK_OFF", "turn its flag on"],
    ["WORK_SANDBOX", "Check its id"],
    ["WORK_TICKET", "Check the number"],
    ["WORK_BUSY", "works on another ticket"],
    ["WORK_SOURCE", "could not read the source"],
    ["WORK_SOURCE_SIZE", "too large"],
    ["WORK_RELAY", "relay into the agent sandbox failed"],
    ["WORK_OWNER", "owner-login"],
  ])("names the next step for the refusal %s", (code, step) => {
    expect(refusalFor(409, { code })).toContain(step);
  });

  test("tells a 401 to confirm the sign-in again", () => {
    expect(refusalFor(401, {})).toContain("confirm the sign-in in the browser");
  });

  test("names the status and the code of a refusal with no step of its own, and asks the owner", () => {
    const text = refusalFor(418, { code: "TEAPOT_OPEN" });
    expect(text).toContain("answered 418 TEAPOT_OPEN");
    expect(text).toContain("ask the owner of agent-runtime");
  });

  test("passes on the message that the service sends with the refusal", () => {
    expect(
      refusalFor(409, { code: "WORK_BUSY", message: "ticket 1 runs" }),
    ).toContain("The service said: ticket 1 runs");
  });
});

describe("nextStepFor", () => {
  test.each([
    ["WORK_NOT_STARTED", "did not start"],
    ["WORK_EMPTY", "ended with no code"],
    ["WORK_LOST", "was lost"],
  ])("names the next step for the failed state code %s", (code, step) => {
    expect(nextStepFor(code)).toContain(step);
  });

  test("tells the person to end the sandbox and the session for RESULT_SECRET", () => {
    expect(nextStepFor("RESULT_SECRET")).toBe(
      "End the agent sandbox, then end the session in the account settings.",
    );
  });

  test("gives the refused-result step to another RESULT code", () => {
    expect(nextStepFor("RESULT_OTHER")).toContain("refused the result");
  });
});
