import { expect, test } from "vitest";
import { checklistItemsOn } from "./bump-checklist-gate.js";

test("checklistItemsOn is true only while app-delivery-bump-checklist is on, so the checklist items run only behind the flag", () => {
  expect(
    checklistItemsOn({ features: { "app-delivery-bump-checklist": true } }),
  ).toBe(true);
  expect(
    checklistItemsOn({ features: { "app-delivery-bump-checklist": false } }),
  ).toBe(false);
  expect(checklistItemsOn({})).toBe(false);
});
