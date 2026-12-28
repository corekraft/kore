import { expect, test } from "vitest";
import { parseVersion, versionRefusal } from "./secrets-api-version.js";

const target = { suborg: "acme", service: "billing", name: "api-key" };

test("parseVersion reads a bare whole number and a quoted entity tag", () => {
  expect(parseVersion("3")).toBe(3);
  expect(parseVersion("12")).toBe(12);
  expect(parseVersion('"3"')).toBe(3);
});

test("parseVersion refuses zero, a leading zero, a fraction, the asterisk and text", () => {
  for (const text of ["0", "03", "1.5", "*", '"*"', "three", ""]) {
    expect(parseVersion(text)).toBeUndefined();
  }
});

test("versionRefusal refuses a delete with no usable If-Match, and names the header and the list path", () => {
  const refusal = versionRefusal(target, "*", 3, undefined);
  expect(refusal?.status).toBe(412);
  expect(refusal?.error).toContain(
    "The If-Match header must be the current version number of billing/api-key",
  );
  expect(refusal?.error).toContain("GET /v1/suborgs/acme/secrets");
});

test("versionRefusal refuses a delete of a secret that has no current version", () => {
  const refusal = versionRefusal(target, "3", undefined, 3);
  expect(refusal?.status).toBe(412);
  expect(refusal?.error).toContain("billing/api-key has no current version");
});

test("versionRefusal refuses an If-Match that is not the current version, and keeps the secret", () => {
  const refusal = versionRefusal(target, "2", 3, 2);
  expect(refusal?.status).toBe(412);
  expect(refusal?.error).toContain("does not match the current version");
});

test("versionRefusal accepts the current version and answers nothing", () => {
  expect(versionRefusal(target, "3", 3, 3)).toBeUndefined();
});
