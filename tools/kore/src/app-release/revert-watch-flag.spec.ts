import { expect, test } from "vitest";
import { revertWatchFlag, revertWatchOn } from "./revert-watch-flag.js";

test("revertWatchFlag names the app-delivery-revert flag", () => {
  expect(revertWatchFlag).toBe("app-delivery-revert");
});

test("revertWatchOn is true only while app-delivery-revert is on", () => {
  expect(revertWatchOn({ features: { "app-delivery-revert": true } })).toBe(
    true,
  );
});

test("revertWatchOn is false while app-delivery-revert is off", () => {
  expect(revertWatchOn({ features: { "app-delivery-revert": false } })).toBe(
    false,
  );
});

test("revertWatchOn is false when the environment does not set app-delivery-revert, even with other flags on", () => {
  expect(revertWatchOn({})).toBe(false);
  expect(
    revertWatchOn({ features: { "app-delivery-bump-checklist": true } }),
  ).toBe(false);
});
