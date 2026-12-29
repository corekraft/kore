import { expect, test } from "vitest";
import {
  failureCauseOf,
  failureCauses,
  failureDetail,
  openBaoErrorTexts,
  redactStoreErrorText,
  SecretsServerFailure,
  storeErrorDetail,
} from "./secrets-server-failure.js";

test("the failure causes are the five words, in this order", () => {
  expect(failureCauses).toEqual([
    "no-token",
    "unreachable",
    "refused",
    "unreadable-answer",
    "other",
  ]);
});

test("a SecretsServerFailure is an Error that keeps its message and its cause", () => {
  const failure = new SecretsServerFailure(
    "OpenBao cannot be reached.",
    "unreachable",
  );
  expect(failure).toBeInstanceOf(Error);
  expect(failure.message).toBe("OpenBao cannot be reached.");
  expect(failure.failureCause).toBe("unreachable");
});

test("a SecretsServerFailure without a cause has the cause other", () => {
  const failure = new SecretsServerFailure("The suborg is wrong.");
  expect(failure.failureCause).toBe("other");
});

test("failureDetail gives the message of a SecretsServerFailure", () => {
  const failure = new SecretsServerFailure("OpenBao refused the read.");
  expect(failureDetail(failure)).toBe("OpenBao refused the read.");
});

test("failureDetail gives only the name of any other Error, and never its message", () => {
  const detail = failureDetail(new TypeError("socket closed with a detail"));
  expect(detail).toBe("TypeError");
  expect(detail).not.toContain("socket closed");
});

test("failureDetail says that a value is not an error when it is not one", () => {
  expect(failureDetail("boom")).toBe("a value that is not an error");
});

test("failureCauseOf gives the cause of a SecretsServerFailure", () => {
  const failure = new SecretsServerFailure("refused", "refused");
  expect(failureCauseOf(failure)).toBe("refused");
});

test("failureCauseOf gives other for any error that is not a SecretsServerFailure, and for any value", () => {
  expect(failureCauseOf(new Error("plain"))).toBe("other");
  expect(failureCauseOf("boom")).toBe("other");
});

test("openBaoErrorTexts reads the error strings of the store answer, and none when the answer is not JSON", () => {
  expect(
    openBaoErrorTexts(JSON.stringify({ errors: ["denied", 7, "closed"] })),
  ).toEqual(["denied", "closed"]);
  expect(openBaoErrorTexts("not json")).toEqual([]);
  expect(openBaoErrorTexts(JSON.stringify({ errors: "denied" }))).toEqual([]);
});

test("redactStoreErrorText replaces each secret, its token and its JWT with a fixed mark", () => {
  const value = "value-under-test-9a3c";
  const token = "token-under-test-7b21";
  const jwt = ["eyJhbGciOiJSUzI1NiJ9", "eyJzdWIiOiJwcm9vZiJ9", "c2ln"].join(
    ".",
  );
  const text = redactStoreErrorText(
    `denied ${token} and ${value} with ${jwt}`,
    [token, value, ""],
  );
  expect(text).toContain("denied");
  expect(text).not.toContain(token);
  expect(text).not.toContain(value);
  expect(text).not.toContain(jwt);
  expect(text.match(/\[redacted\]/g)?.length).toBe(3);
});

test("storeErrorDetail gives the store error texts with no token and no value, and nothing for an answer without errors", () => {
  const detail = storeErrorDetail(
    JSON.stringify({ errors: ["denied with token-value and secret-value"] }),
    ["token-value", "secret-value"],
  );
  expect(detail).toContain("denied with");
  expect(detail).not.toContain("token-value");
  expect(detail).not.toContain("secret-value");
  expect(storeErrorDetail(JSON.stringify({ data: {} }), [])).toBe("");
});

test.each(["s", "b", "r"])(
  "redactStoreErrorText hides an OpenBao token with the prefix %s.",
  (prefix) => {
    const token = [prefix, "x".repeat(24)].join(".");
    expect(redactStoreErrorText(`denied with ${token}`, [])).toBe(
      "denied with [redacted]",
    );
  },
);

test("redactStoreErrorText keeps ordinary text: a file name, a short dotted word and a host name with a prefix-like label", () => {
  const text =
    "read /tmp/secrets-api-proof-audit.log, a short s.short word, host kore-s.kore-cluster-name-long-enough.example";
  expect(redactStoreErrorText(text, [])).toBe(text);
});
