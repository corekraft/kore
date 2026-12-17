import { expect, test } from "vitest";
import { checklistItemsOn, gateBumpChecklist } from "./bump-checklist-gate.js";

test("checklistItemsOn is true only while app-delivery-bump-checklist is on, so the checklist items run only behind the flag", () => {
  expect(
    checklistItemsOn({ features: { "app-delivery-bump-checklist": true } }),
  ).toBe(true);
  expect(
    checklistItemsOn({ features: { "app-delivery-bump-checklist": false } }),
  ).toBe(false);
  expect(checklistItemsOn({})).toBe(false);
});

test("gateBumpChecklist returns no gate result while app-delivery-bump-checklist is off", () => {
  expect(
    gateBumpChecklist({ features: { "app-delivery-bump-checklist": false } }),
  ).toBeUndefined();
});

test("gateBumpChecklist returns no gate result when the flag is not set in the environment", () => {
  expect(gateBumpChecklist({})).toBeUndefined();
});

test("gateBumpChecklist refuses every bump while app-delivery-bump-checklist is on, because the checklist is not built yet", () => {
  expect(
    gateBumpChecklist({ features: { "app-delivery-bump-checklist": true } }),
  ).toEqual({
    verdict: "refused",
    message:
      "the bump checklist is not built yet, so no bump can merge while app-delivery-bump-checklist is on; turn the flag off in this environment until the checklist is built",
  });
});
