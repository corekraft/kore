import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  checkFlagStateChange,
  type FlagStateChange,
} from "./flag-state-change.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
}));

const environment = { features: { "app-delivery-queue": true } };
const off = JSON.stringify({ flags: { "checkout.new-cart": false } });
const on = JSON.stringify({ flags: { "checkout.new-cart": true } });

function change(overrides: Partial<FlagStateChange>): FlagStateChange {
  return { service: "checkout", oldState: off, newState: on, ...overrides };
}

function refusedWith(text: string) {
  return { action: "refused", reason: expect.stringContaining(text) };
}

function allowedWith(text: string) {
  return { action: "allowed", reason: expect.stringContaining(text) };
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("refuses every flag state change while app-delivery-queue is off, and the reason names the flag", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(checkFlagStateChange(environment, change({}))).toEqual(
    refusedWith("app-delivery-queue"),
  );
  expect(
    checkFlagStateChange(environment, change({ oldState: on, newState: off })),
  ).toEqual(refusedWith("app-delivery-queue"));
});

test("reads app-delivery-queue through featureEnabled before it checks the state", () => {
  checkFlagStateChange(environment, change({}));
  expect(featureEnabled).toHaveBeenCalledWith(
    environment,
    "app-delivery-queue",
  );
});

test("refuses a turn-on and says the manifest check comes in the next change", () => {
  expect(checkFlagStateChange(environment, change({}))).toEqual(
    refusedWith(
      "the manifest check that admits a turn-on comes in the next change",
    ),
  );
});

test("names the flag that would turn on when it refuses a turn-on", () => {
  expect(checkFlagStateChange(environment, change({}))).toEqual(
    refusedWith("checkout.new-cart would turn on"),
  );
});

test("refuses a turn-on when the old state does not hold the flag", () => {
  expect(
    checkFlagStateChange(
      environment,
      change({ oldState: JSON.stringify({ flags: {} }) }),
    ),
  ).toEqual(refusedWith("would turn on"));
});

test("judges an unreadable old state as all flags off, so a turn-on is still refused", () => {
  expect(
    checkFlagStateChange(environment, change({ oldState: "not a state" })),
  ).toEqual(refusedWith("would turn on"));
});

test("allows a turn-off", () => {
  expect(
    checkFlagStateChange(environment, change({ oldState: on, newState: off })),
  ).toEqual(allowedWith("no flag of checkout turns on"));
});

test("allows the removal of a retired name", () => {
  expect(
    checkFlagStateChange(
      environment,
      change({
        oldState: JSON.stringify({
          flags: { "checkout.retired": true, "checkout.new-cart": false },
        }),
        newState: off,
      }),
    ),
  ).toMatchObject({ action: "allowed" });
});

test("allows a change that turns no flag on", () => {
  expect(
    checkFlagStateChange(environment, change({ oldState: off, newState: off })),
  ).toEqual(allowedWith("no flag of checkout turns on"));
});

test("refuses a turn-off whose new state holds a value that is not boolean", () => {
  expect(
    checkFlagStateChange(
      environment,
      change({
        oldState: on,
        newState: JSON.stringify({ flags: { "checkout.new-cart": "off" } }),
      }),
    ),
  ).toEqual(refusedWith("the state must be true or false"));
});

test("refuses a turn-off whose new state names a flag without the service prefix", () => {
  expect(
    checkFlagStateChange(
      environment,
      change({
        oldState: on,
        newState: JSON.stringify({ flags: { "search.rank": false } }),
      }),
    ),
  ).toEqual(refusedWith('name must start with the service prefix "checkout."'));
});

test("refuses a turn-on whose new state names a flag without the service prefix", () => {
  expect(
    checkFlagStateChange(
      environment,
      change({ newState: JSON.stringify({ flags: { "search.rank": true } }) }),
    ),
  ).toEqual(refusedWith('name must start with the service prefix "checkout."'));
});

test("refuses a state that is not JSON, and says to write it in JSON syntax", () => {
  expect(
    checkFlagStateChange(
      environment,
      change({ oldState: on, newState: "flags:\n  checkout.new-cart: false" }),
    ),
  ).toEqual(refusedWith("write it in JSON syntax"));
});
