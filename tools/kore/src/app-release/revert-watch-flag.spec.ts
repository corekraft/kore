import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import { revertWatchFlag, revertWatchOn } from "./revert-watch-flag.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
});

test("revertWatchFlag names the app-delivery-revert flag", () => {
  expect(revertWatchFlag).toBe("app-delivery-revert");
});

test("revertWatchOn asks the environment about app-delivery-revert and nothing else", () => {
  const flags = { features: { "app-delivery-revert": true } };
  vi.mocked(featureEnabled).mockReturnValue(true);
  revertWatchOn(flags);
  expect(featureEnabled).toHaveBeenCalledOnce();
  expect(featureEnabled).toHaveBeenCalledWith(flags, "app-delivery-revert");
});

test("revertWatchOn is true while the environment reports app-delivery-revert on", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(revertWatchOn({ features: { "app-delivery-revert": true } })).toBe(
    true,
  );
});

test("revertWatchOn is false while the environment reports app-delivery-revert off", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(revertWatchOn({ features: { "app-delivery-revert": false } })).toBe(
    false,
  );
});
