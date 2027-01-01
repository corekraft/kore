import { expect, test, vi } from "vitest";

const localRegistryReferenceMock = vi.hoisted(() => vi.fn());
vi.mock("../../src/images/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/images/index.js")>()),
  localRegistryReference: localRegistryReferenceMock,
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

const gateName = "kore-application-admission";
const gateResource = "koreapplicationadmission.constraints.gatekeeper.sh";

function gatedRunner(calls: Call[], generation: string): Runner {
  const inner = healthyRunner(calls);
  return {
    async run(command, args, options) {
      if (command === "kubectl" && args.includes(`${gateResource}/${gateName}`)) {
        calls.push({ command, args });
        return {
          stdout: JSON.stringify({
            spec: { parameters: { generation, state: "open" } },
          }),
          stderr: "",
          code: 0,
        };
      }
      return inner.run(command, args, options);
    },
  };
}

test("kore app up of grants on local passes the Crossplane binding and installs both grants releases", async () => {
  localRegistryReferenceMock.mockImplementation(passthroughRegistry);
  const repository = withGatewayFlagsOff(await loadRepository("local"));
  const calls: Call[] = [];

  await appUp(
    repository,
    gatedRunner(calls, platformGeneration(repository)),
    "grants",
    lockedImage(),
    { publicKey: "grants-path-key" },
  );

  const installs = calls
    .filter(({ command, args }) => command === "helm" && args[1] === "--install")
    .map(({ args }) => args[2]);
  expect(installs).toEqual(["grants-resources", "grants"]);
});
