import { expect, test } from "vitest";
import {
  CheckAndSetRefused,
  RESERVED_PREFIX,
  TOKEN_SERVICE,
  checkExpectedVersion,
  checkRequestId,
  isCheckAndSetRefusal,
  isReservedName,
  isRequestId,
  requestKeyOf,
  reservedServiceRefusal,
} from "./secrets-token-request.js";

const requestId = "0b7e2c4a-6f1d-4e8b-9a3c-5d2f1e0c9b8a";

function responseWith(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("the token service is kore-api-tokens, and the reserved prefix is kore-", () => {
  expect(TOKEN_SERVICE).toBe("kore-api-tokens");
  expect(RESERVED_PREFIX).toBe("kore-");
});

test("isReservedName reserves each name that starts with the kore- prefix", () => {
  expect(isReservedName("kore-api-tokens")).toBe(true);
  expect(isReservedName("kore-billing")).toBe(true);
  expect(isReservedName("billing")).toBe(false);
  expect(isReservedName("my-kore-tool")).toBe(false);
});

test("the reserved-name refusal names the prefix and the other service name to write under", () => {
  expect(reservedServiceRefusal).toContain("kore-");
  expect(reservedServiceRefusal).toContain("billing");
  expect(reservedServiceRefusal).toContain("then retry");
});

test("isRequestId accepts a lower-case UUID", () => {
  expect(isRequestId(requestId)).toBe(true);
});

test("isRequestId refuses an upper-case UUID, a UUID without hyphens, and any other text", () => {
  expect(isRequestId(requestId.toUpperCase())).toBe(false);
  expect(isRequestId(requestId.replaceAll("-", ""))).toBe(false);
  expect(isRequestId("not-a-request-id")).toBe(false);
  expect(isRequestId("")).toBe(false);
});

test("requestKeyOf prefixes a request ID with request-", () => {
  expect(requestKeyOf(requestId)).toBe(`request-${requestId}`);
});

test("checkRequestId passes a lower-case UUID and throws for any other value", () => {
  expect(() => checkRequestId(requestId)).not.toThrow();
  expect(() => checkRequestId("not-a-request-id")).toThrow(
    "The request ID must be a lower-case UUID, such as 0b7e2c4a-6f1d-4e8b-9a3c-5d2f1e0c9b8a. Make one request ID for each new value, then retry.",
  );
});

test("a check-and-set refusal is named CheckAndSetRefused, says nothing was written, and says how to retry", () => {
  const refusal = new CheckAndSetRefused();
  expect(refusal).toBeInstanceOf(Error);
  expect(refusal.name).toBe("CheckAndSetRefused");
  expect(refusal.message).toContain("Nothing was written.");
  expect(refusal.message).toContain(
    "Read the current version of the token, then retry",
  );
});

test("isCheckAndSetRefusal recognises a 400 whose errors name check-and-set", async () => {
  const refusal = responseWith(400, {
    errors: ["check-and-set parameter did not match the current version"],
  });
  await expect(isCheckAndSetRefusal(refusal)).resolves.toBe(true);
});

test("isCheckAndSetRefusal refuses a 400 with other errors, a non-400 status, and a body that is not JSON", async () => {
  await expect(
    isCheckAndSetRefusal(responseWith(400, { errors: ["permission denied"] })),
  ).resolves.toBe(false);
  await expect(
    isCheckAndSetRefusal(
      responseWith(403, { errors: ["check-and-set parameter did not match"] }),
    ),
  ).resolves.toBe(false);
  await expect(
    isCheckAndSetRefusal(new Response("not json", { status: 400 })),
  ).resolves.toBe(false);
});

test("isCheckAndSetRefusal ignores a non-text error item", async () => {
  const refusal = responseWith(400, {
    errors: [{ message: "check-and-set" }, 7],
  });
  await expect(isCheckAndSetRefusal(refusal)).resolves.toBe(false);
});

test("checkExpectedVersion accepts a whole number from 0 up", () => {
  expect(() => checkExpectedVersion(0)).not.toThrow();
  expect(() => checkExpectedVersion(2)).not.toThrow();
});

test("checkExpectedVersion refuses a negative, fractional or non-numeric version, and says what to read", () => {
  const message =
    "The expected version must be a whole number from 0 up, such as 2. Read the current version of the token, then retry.";
  expect(() => checkExpectedVersion(-1)).toThrow(message);
  expect(() => checkExpectedVersion(1.5)).toThrow(message);
  expect(() => checkExpectedVersion(Number.NaN)).toThrow(message);
});
