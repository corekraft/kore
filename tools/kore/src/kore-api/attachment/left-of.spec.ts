import { expect, test } from "vitest";
import { leftOf, type AppRecord } from "./left-of.js";

const withBoth: AppRecord = {
  name: "undercurrent",
  environments: ["nonprod", "prod"],
};
const withoutNonprod: AppRecord = {
  name: "undercurrent",
  environments: ["prod"],
};

test("returns the environment that the new record drops", () => {
  expect(leftOf(withBoth, withoutNonprod)).toEqual([
    { kind: "environment", environment: "nonprod" },
  ]);
});

test("returns the service when the new record is absent", () => {
  expect(leftOf(withBoth, undefined)).toEqual([
    { kind: "service", service: "undercurrent" },
  ]);
});
