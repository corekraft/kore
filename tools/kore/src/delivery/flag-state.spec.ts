import { expect, test } from "vitest";
import type { FlagsManifest } from "./flags-manifest.js";
import { parseFlagState } from "./flag-state.js";

const manifest: FlagsManifest = {
  service: "leads",
  flags: [
    {
      name: "leads.new-checkout",
      default: false,
      owner: "checkout-team",
      safetyPattern: "feature-flagged",
      expiry: "2027-06-30",
      rollout: {
        kind: "flag",
        criteria: ["checkout-errors-below-0.5-percent"],
        soakHours: 4,
      },
    },
    {
      name: "leads.beta-search",
      default: false,
      owner: "search-team",
      safetyPattern: "dark-launched",
      expiry: "2027-09-30",
      rollout: {
        kind: "dark-launch",
        criteria: ["search-latency-under-200ms"],
        soakHours: 24,
      },
    },
  ],
};

const stateText = (flags: unknown) => JSON.stringify({ flags });

test("a state file of declared flags with boolean values parses with no failures", () => {
  const result = parseFlagState(
    stateText({ "leads.new-checkout": true, "leads.beta-search": false }),
    manifest,
  );
  expect(result.failures).toEqual([]);
  expect(result.state).toEqual({
    flags: { "leads.new-checkout": true, "leads.beta-search": false },
  });
});

test("an empty flags object is a valid state, so every flag reads as off", () => {
  const result = parseFlagState(stateText({}), manifest);
  expect(result.failures).toEqual([]);
  expect(result.state).toEqual({ flags: {} });
});

test("a flag the app's manifest does not declare is refused, so the platform never turns on an unknown flag", () => {
  const result = parseFlagState(
    stateText({ "leads.unknown-flag": true }),
    manifest,
  );
  expect(result.state).toBeUndefined();
  expect(result.failures).toEqual([
    "flag leads.unknown-flag is not declared in flags.yaml; declare it in the app's manifest before its state is set",
  ]);
});

test("a flag name without the service prefix is refused, and only the prefix is named", () => {
  const result = parseFlagState(
    stateText({ "checkout.new-flow": true }),
    manifest,
  );
  expect(result.state).toBeUndefined();
  expect(result.failures).toEqual([
    'flag checkout.new-flow: name must start with the service prefix "leads."',
  ]);
});

test.each([
  ["a string", "on"],
  ["a number", 1],
  ["null", null],
  ["an object", { on: true }],
  ["a list", [true]],
])(
  "a flag whose state is %s is refused, since a state is true or false",
  (_label, value) => {
    const result = parseFlagState(
      stateText({ "leads.new-checkout": value }),
      manifest,
    );
    expect(result.state).toBeUndefined();
    expect(result.failures).toEqual([
      "flag leads.new-checkout: the state must be true or false",
    ]);
  },
);

test("a state file with a key other than flags is refused, rather than silently ignored", () => {
  const result = parseFlagState(
    JSON.stringify({ flags: {}, extra: true }),
    manifest,
  );
  expect(result.state).toBeUndefined();
  expect(result.failures).toEqual([
    'flag state: unknown key "extra"; the only allowed key is flags',
  ]);
});

test("a state file whose flags value is not an object of flag names is refused", () => {
  const result = parseFlagState(stateText([true]), manifest);
  expect(result.state).toBeUndefined();
  expect(result.failures).toEqual([
    "flag state: flags must be an object of flag name to true or false",
  ]);
});

test("a state file that is not JSON-compatible text is refused with the reason", () => {
  const result = parseFlagState("flags: {}", manifest);
  expect(result.state).toBeUndefined();
  expect(result.failures).toHaveLength(1);
  expect(result.failures[0]).toMatch(
    /^flag state is not JSON-compatible YAML \(.+\); write it in JSON syntax/,
  );
});
