import { expect, test } from "vitest";
import {
  madeUpNameRefusal,
  madeUpWritePasses,
} from "./secrets-made-up-value.js";

const made = "made-up-value-7f3a";
const madeName = "made-up-api-key";

test("passes a write under a made-up name with a made-up value, while the setting is on", () => {
  expect(madeUpWritePasses(madeName, made, true)).toBe(true);
});

test.each([
  ["the setting is off", madeName, made, false],
  ["the name has no start", "api-key", made, true],
  ["the name is `Made-up-`", "Made-up-api-key", made, true],
  ["the name has a space before the start", " made-up-api-key", made, true],
  ["the name is `made-up` with no dash", "madeup-api-key", made, true],
  ["the value has no start", madeName, "value-under-test-7f3a", true],
  ["the value is `Made-up-`", madeName, "Made-up-value-7f3a", true],
  ["the value has a space before the start", madeName, " made-up-value", true],
  ["the value is `made-up` with no dash", madeName, "madeup-value-7f3a", true],
])("refuses the write when %s", (_reason, name, value, settingOn) => {
  expect(madeUpWritePasses(name, value, settingOn)).toBe(false);
});

test("names the made-up start in the refusal of a made-up name with another value, and never the value", () => {
  const refusal = madeUpNameRefusal(madeName, "value-under-test-7f3a");
  expect(refusal).toContain("`made-up-api-key`");
  expect(refusal).toContain("`made-up-`");
  expect(refusal).not.toContain("value-under-test-7f3a");
});

test("gives no refusal for a made-up name with a made-up value, or for a name with no start", () => {
  expect(madeUpNameRefusal(madeName, made)).toBeUndefined();
  expect(madeUpNameRefusal("api-key", "value-under-test-7f3a")).toBeUndefined();
});
