import { expect, test, vi } from "vitest";

const registryReference = vi.hoisted(() => vi.fn());
vi.mock("../../src/images/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/images/index.js")>()),
  localRegistryReference: registryReference,
}));

import { loadRepository } from "../../src/config/index.js";
import { appUp } from "../../src/app/index.js";
import { platformGeneration } from "../../src/platform/index.js";
import {
  healthyRunner,
  lockedImage,
  passthroughRegistry,
  withGatewayFlagsOff,
  type Call,
} from "../../src/testing/index.js";
import type { Runner } from "../../src/runtime/index.js";

test("kore app up of grants on local passes the Crossplane binding and installs both grants releases", async () => {
  registryReference.mockImplementation(passthroughRegistry);
  const repository = withGatewayFlagsOff(await loadRepository("local"));
  const generation = platformGeneration(repository);
  const calls: Call[] = [];
  const inner = healthyRunner(calls);
  const gate =
    "koreapplicationadmission.constraints.gatekeeper.sh/kore-application-admission";
  const runner: Runner = {
    run: (command, args, options) =>
      command === "kubectl" && args.includes(gate)
        ? Promise.resolve({
            stdout: JSON.stringify({
              spec: { parameters: { generation, state: "open" } },
            }),
            stderr: "",
            code: 0,
          })
        : inner.run(command, args, options),
  };

  await appUp(repository, runner, "grants", lockedImage(), {
    publicKey: "grants-path-key",
  });

  expect(
    calls
      .filter(
        ({ command, args }) => command === "helm" && args[1] === "--install",
      )
      .map(({ args }) => args[2]),
  ).toEqual(["grants-resources", "grants"]);
});
