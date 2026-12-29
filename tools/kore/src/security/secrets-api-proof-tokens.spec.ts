import { expect, test } from "vitest";
import { holdsKeyOrToken } from "./secrets-api-proof-leftovers.live.js";
import { redactDiagnosis } from "./secrets-api-proof-diagnose.live.js";

const ordinary =
  "/tmp/secrets-api-proof-audit.log on kore-s.kore-cluster-name-long-enough.example";

test.each(["s", "b", "r"])(
  "holdsKeyOrToken finds an OpenBao token with the prefix %s.",
  (prefix) => {
    const token = [prefix, "x".repeat(24)].join(".");
    expect(holdsKeyOrToken(`the store wrote ${token} into a file`)).toBe(true);
  },
);

test("holdsKeyOrToken passes ordinary text: a file name and a host name with a prefix-like label", () => {
  expect(holdsKeyOrToken(ordinary)).toBe(false);
});

test.each(["s", "b", "r"])(
  "redactDiagnosis hides an OpenBao token with the prefix %s.",
  (prefix) => {
    const token = [prefix, "x".repeat(24)].join(".");
    expect(redactDiagnosis(`denied with ${token}`, [])).toBe(
      "denied with [redacted]",
    );
  },
);

test("redactDiagnosis keeps ordinary text: a file name and a host name with a prefix-like label", () => {
  expect(redactDiagnosis(`read ${ordinary}`, [])).toBe(`read ${ordinary}`);
});
