import { expect, test } from "vitest";
import {
  failureCauseOf,
  failureCauses,
  failureDetail,
  SecretsServerFailure,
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
