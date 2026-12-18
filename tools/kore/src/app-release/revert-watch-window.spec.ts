import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  effectiveWindowMinutes,
  revertWindowOn,
} from "./revert-watch-window.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
});

function release(name: string, spec: Record<string, unknown> = {}) {
  return { metadata: { name }, spec };
}

test("the revert window of an app that names none is 15 minutes", () => {
  expect(effectiveWindowMinutes(release("leads"))).toBe(15);
});

test("the revert window of an app that raises it is the raised value", () => {
  expect(
    effectiveWindowMinutes(release("leads", { revertWindowMinutes: 30 })),
  ).toBe(30);
});

test("the revert window accepts exactly 15 minutes", () => {
  expect(
    effectiveWindowMinutes(release("leads", { revertWindowMinutes: 15 })),
  ).toBe(15);
});

test("the revert window refuses a lowered value and names the app, saying the window is never lowered", () => {
  expect(() =>
    effectiveWindowMinutes(release("leads", { revertWindowMinutes: 5 })),
  ).toThrow(
    "the revert window of leads is 5 minutes, which is below the 15 minute minimum. The revert window is never lowered below 15 minutes.",
  );
});

test.each([14.5, "20", null, NaN, true])(
  "the revert window refuses the value %s, which is not an integer, and names the app",
  (revertWindowMinutes) => {
    expect(() =>
      effectiveWindowMinutes(release("leads", { revertWindowMinutes })),
    ).toThrow(
      "the revert window of leads in spec.revertWindowMinutes is not a whole number of minutes.",
    );
  },
);

test("revertWindowOn asks the environment about app-delivery-revert and nothing else", () => {
  const flags = { features: { "app-delivery-revert": true } };
  vi.mocked(featureEnabled).mockReturnValue(true);
  revertWindowOn(flags);
  expect(featureEnabled).toHaveBeenCalledOnce();
  expect(featureEnabled).toHaveBeenCalledWith(flags, "app-delivery-revert");
});

test("revertWindowOn is false while the environment reports app-delivery-revert off", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(revertWindowOn({ features: { "app-delivery-revert": false } })).toBe(
    false,
  );
});
