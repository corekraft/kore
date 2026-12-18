import { expect, test } from "vitest";
import {
  decided,
  readFlag,
  refused,
  skipped,
} from "./delivery-pass-outcome.js";

test("readFlag returns the value the flag read gives", () => {
  expect(readFlag(() => true)).toBe(true);
  expect(readFlag(() => false)).toBe(false);
});

test("readFlag counts a part as off when reading its flag throws", () => {
  expect(
    readFlag(() => {
      throw new Error("the features of nonprod could not be read");
    }),
  ).toBe(false);
});

test("skipped names the flag and says the part is skipped because the flag is off", () => {
  expect(skipped("app-delivery-queue")).toEqual({
    state: "skipped",
    reason: "flag off",
    flag: "app-delivery-queue",
  });
});

test("refused carries the reason and no decision", () => {
  expect(refused("the diff changes a file outside the release")).toEqual({
    state: "refused",
    reason: "the diff changes a file outside the release",
  });
});

test("decided carries the decision and no reason", () => {
  expect(decided({ verdict: "pass" })).toEqual({
    state: "decided",
    decision: { verdict: "pass" },
  });
});
