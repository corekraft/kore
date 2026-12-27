import { expect, test } from "vitest";
import { answerFromStatus, attachmentRequestKey } from "./pushed.js";

test("gives the same key for two calls with the same member and environment", () => {
  expect(attachmentRequestKey("orders", "prod")).toBe(
    attachmentRequestKey("orders", "prod"),
  );
});

test("gives a different key when the environment differs", () => {
  expect(attachmentRequestKey("orders", "prod")).not.toBe(
    attachmentRequestKey("orders", "staging"),
  );
});

test("accepts every status from 200 to 299", () => {
  expect(answerFromStatus(200, {})).toEqual({ kind: "accepted" });
  expect(answerFromStatus(299, {})).toEqual({ kind: "accepted" });
});

test("refuses a 422 with the reason the body gives", () => {
  expect(
    answerFromStatus(422, {
      reason: "The flag service has no caller row for orders.",
    }),
  ).toEqual({
    kind: "refused",
    reason: "The flag service has no caller row for orders.",
    nextStep: expect.any(String),
  });
});

test("refuses every status from 400 to 499", () => {
  for (const status of [400, 499]) {
    expect(answerFromStatus(status, { reason: "Refused." })).toMatchObject({
      kind: "refused",
    });
  }
});

test("refuses a 4xx reply whose body gives no reason, and says so", () => {
  expect(answerFromStatus(422, undefined)).toEqual({
    kind: "refused",
    reason: expect.stringContaining("gave no reason"),
    nextStep: expect.any(String),
  });
});

test("treats a 503 as unreachable and names the status", () => {
  expect(answerFromStatus(503, {})).toEqual({
    kind: "unreachable",
    cause: expect.stringContaining("503"),
    nextStep: expect.any(String),
  });
});

test("treats a timeout, which has no status, as unreachable", () => {
  expect(answerFromStatus(null, undefined)).toEqual({
    kind: "unreachable",
    cause: expect.stringContaining("timeout"),
    nextStep: expect.any(String),
  });
});

test("treats a status outside 200 to 499 as unreachable", () => {
  for (const status of [301, 500]) {
    expect(answerFromStatus(status, {})).toMatchObject({
      kind: "unreachable",
    });
  }
});
