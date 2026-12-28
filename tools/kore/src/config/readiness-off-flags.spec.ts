import { expect, test } from "vitest";
import { readinessGatedOff } from "./features.js";
import type { Environment } from "./types.js";

const mirror =
  "clusterimagepolicy.policy.sigstore.dev/kore-app-agent-runtime-mirror";

function environment(features?: Record<string, unknown>): Environment {
  return { name: "local", features } as unknown as Environment;
}

test("a readiness resource that a flag turns off is not waited on while that flag is on, and waited on while it is off", () => {
  const component = {
    readinessOffFlags: { [mirror]: "local-app-admission" },
  };
  expect(readinessGatedOff(environment(undefined), component, mirror)).toBe(
    false,
  );
  expect(
    readinessGatedOff(
      environment({ "local-app-admission": true }),
      component,
      mirror,
    ),
  ).toBe(true);
});

test("a readiness resource with no off-flag is waited on whatever the flags are", () => {
  expect(
    readinessGatedOff(environment({ "local-app-admission": true }), {}, mirror),
  ).toBe(false);
});
