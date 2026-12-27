import { expect, test, vi } from "vitest";
import { runChecklistItem } from "./bump-checklist-run.js";

test("runChecklistItem does not run a checklist item while app-delivery-bump-checklist is off, so no item result is reached", async () => {
  const check = vi.fn(() => ({
    item: "signer-trusted" as const,
    verdict: "pass" as const,
  }));
  expect(
    await runChecklistItem(
      { features: { "app-delivery-bump-checklist": false } },
      check,
    ),
  ).toBeUndefined();
  expect(await runChecklistItem({}, check)).toBeUndefined();
  expect(check).not.toHaveBeenCalled();
});

test("runChecklistItem runs a checklist item and returns its result while app-delivery-bump-checklist is on", async () => {
  const result = { item: "version-greater" as const, verdict: "pass" as const };
  const check = vi.fn(async () => result);
  expect(
    await runChecklistItem(
      { features: { "app-delivery-bump-checklist": true } },
      check,
    ),
  ).toEqual(result);
  expect(check).toHaveBeenCalledTimes(1);
});
