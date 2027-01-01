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
  const loaded = withGatewayFlagsOff(await loadRepository("local"));
  const repository = {
    ...loaded,
    environment: {
      ...loaded.environment,
      features: { ...loaded.environment.features, "grants-service": true },
    },
  };
  const generation = platformGeneration(repository);
  const calls: Call[] = [];
  const inner = healthyRunner(calls);
  const answer = (stdout: string) =>
    Promise.resolve({ stdout, stderr: "", code: 0 });
  const gate = "koreapplicationadmission.constraints.gatekeeper.sh";
  const activationLabel = "platform\\.kore\\.dev/activation";
  const runner: Runner = {
    run: (command, args, options) => {
      if (command === "kubectl" && args.includes(gate)) {
        return answer(
          JSON.stringify({
            spec: { parameters: { generation, state: "open" } },
          }),
        );
      }
      if (
        command === "kubectl" &&
        args.some((arg) => arg.includes(activationLabel))
      ) {
        return answer(generation);
      }
      if (
        command === "helm" &&
        args[0] === "status" &&
        args[1] === "kore-grants-certificate"
      ) {
        return answer('{"info":{"status":"deployed"}}');
      }
      return inner.run(command, args, options);
    },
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
