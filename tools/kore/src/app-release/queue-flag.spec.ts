import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import { queueFlag, queueOn } from "./queue-flag.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
});

test("queueFlag names the app-delivery-queue flag", () => {
  expect(queueFlag).toBe("app-delivery-queue");
});

test("queueOn asks the environment about app-delivery-queue and nothing else", () => {
  const flags = { features: { "app-delivery-queue": true } };
  vi.mocked(featureEnabled).mockReturnValue(true);
  queueOn(flags);
  expect(featureEnabled).toHaveBeenCalledOnce();
  expect(featureEnabled).toHaveBeenCalledWith(flags, "app-delivery-queue");
});

test("queueOn is true while the environment reports app-delivery-queue on", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(queueOn({ features: { "app-delivery-queue": true } })).toBe(true);
});

test("queueOn is false while the environment reports app-delivery-queue off", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(queueOn({ features: { "app-delivery-queue": false } })).toBe(false);
});
