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
  suborgNameRefusal,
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

test("the reserved-name refusal names the prefix and another service name for the secret, for a write and a delete alike", () => {
  expect(reservedServiceRefusal).toContain("kore-");
  expect(reservedServiceRefusal).toContain("billing");
  expect(reservedServiceRefusal).toContain("then retry");
  expect(reservedServiceRefusal).toContain(
    "another service name for the secret",
  );
});

test("suborgNameRefusal refuses a suborg name that starts with kore-", () => {
  expect(suborgNameRefusal("kore-billing")).toContain("kore-");
});

test("suborgNameRefusal refuses a suborg name that begins with removal-", () => {
  expect(suborgNameRefusal("removal-acme")).toContain("removal-");
});

test("suborgNameRefusal refuses a suborg name that begins with credentials-", () => {
  expect(suborgNameRefusal("credentials-acme")).toContain("credentials-");
});

test("suborgNameRefusal refuses a suborg name that begins with workers-", () => {
  expect(suborgNameRefusal("workers-acme")).toContain("workers-");
});

test("suborgNameRefusal refuses the suborg name any-suborg", () => {
  expect(suborgNameRefusal("any-suborg")).toContain("any-suborg");
});

test("suborgNameRefusal allows the suborg names removal, workers2 and acme", () => {
  expect(suborgNameRefusal("removal")).toBeUndefined();
  expect(suborgNameRefusal("workers2")).toBeUndefined();
  expect(suborgNameRefusal("acme")).toBeUndefined();
});

test("suborgNameRefusal names the rule, the reason and the fix", () => {
  const refusal = suborgNameRefusal("workers-acme") ?? "";
  expect(refusal).toContain("must not begin with");
  expect(refusal).toContain("part of a role name of this stack");
  expect(refusal).toContain("Rename the suborg, then retry.");
});

test("suborgNameRefusal says that this stack keeps any-suborg for one of its roles", () => {
  expect(suborgNameRefusal("any-suborg")).toContain(
    "this stack keeps it for one of its roles",
  );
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

test("checkRequestId passes a lower-case UUID", () => {
  expect(() => checkRequestId(requestId)).not.toThrow();
});

test("checkRequestId refuses a value that is not a UUID", () => {
  expect(() => checkRequestId("not-a-request-id")).toThrow(
    "The request ID must be a lower-case UUID, such as 0b7e2c4a-6f1d-4e8b-9a3c-5d2f1e0c9b8a. Make one request ID for each new value, then retry.",
  );
});

test("CheckAndSetRefused is an Error that carries its own name", () => {
  const refusal = new CheckAndSetRefused();
  expect(refusal).toBeInstanceOf(Error);
  expect(refusal.name).toBe("CheckAndSetRefused");
});

const refusalWritesNothing = "Nothing was written.";

test("the CheckAndSetRefused message says that it wrote nothing", () => {
  expect(new CheckAndSetRefused().message).toContain(refusalWritesNothing);
});

test("the CheckAndSetRefused message says how to retry", () => {
  expect(new CheckAndSetRefused().message).toContain(
    "Read the current version of the token, then retry",
  );
});

test("isCheckAndSetRefusal recognises a 400 whose errors name check-and-set", async () => {
  const refusal = responseWith(400, {
    errors: ["check-and-set parameter did not match the current version"],
  });
  await expect(isCheckAndSetRefusal(refusal)).resolves.toBe(true);
});

test("isCheckAndSetRefusal refuses a 400 whose errors name another refusal", async () => {
  await expect(
    isCheckAndSetRefusal(responseWith(400, { errors: ["permission denied"] })),
  ).resolves.toBe(false);
});

test("isCheckAndSetRefusal refuses a non-400 status", async () => {
  await expect(
    isCheckAndSetRefusal(
      responseWith(403, { errors: ["check-and-set parameter did not match"] }),
    ),
  ).resolves.toBe(false);
});

test("isCheckAndSetRefusal refuses a body that is not JSON", async () => {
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

const expectedVersionMessage =
  "The expected version must be a whole number from 0 up, such as 2. Read the current version of the token, then retry.";

test("checkExpectedVersion refuses a negative version and says what to read", () => {
  expect(() => checkExpectedVersion(-1)).toThrow(expectedVersionMessage);
});

test("checkExpectedVersion refuses a fractional version", () => {
  expect(() => checkExpectedVersion(1.5)).toThrow(expectedVersionMessage);
});

test("checkExpectedVersion refuses a version that is not a number", () => {
  expect(() => checkExpectedVersion(Number.NaN)).toThrow(
    expectedVersionMessage,
  );
});
