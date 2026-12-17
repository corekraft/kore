import { expect, test, vi } from "vitest";
import { checkFlagsDefaultOff } from "./bump-checklist-flags-default-off.js";

function manifestOf(flags: { name: string; default: boolean }[]) {
  return { flags: vi.fn(async () => flags) };
}

test("flags-default-off passes when every flag in the attested flags manifest is default off", async () => {
  expect(
    await checkFlagsDefaultOff(
      manifestOf([{ name: "checkout-v2", default: false }]),
    ),
  ).toEqual({ item: "flags-default-off", verdict: "pass" });
});

test("flags-default-off keeps the pull request open and names the flag that is default on", async () => {
  expect(
    await checkFlagsDefaultOff(
      manifestOf([
        { name: "checkout-v2", default: false },
        { name: "search-rank", default: true },
      ]),
    ),
  ).toMatchObject({
    item: "flags-default-off",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining("search-rank"),
  });
});
