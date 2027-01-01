import { expect, test, vi } from "vitest";

const fs = vi.hoisted(() => ({ readFile: vi.fn() }));
vi.mock("node:fs/promises", () => fs);

import { loadSandboxGrants } from "./sandbox-grants-load.js";
import type { FlagManifest } from "./types.js";

const flags: FlagManifest = {
  flags: [
    {
      name: "agent-runtime-grants",
      kind: "feature",
      applies: ["local", "prod"],
      notApplicable: ["prod"],
      reason:
        "the egress gateway is part of Agent Substrate, which those environments do not run.",
    },
  ],
};

test("refuses agent-runtime-grants on in an environment the flag manifest marks not applicable, and reads no grant list", async () => {
  await expect(
    loadSandboxGrants(
      "/repo",
      {
        name: "prod",
        features: { "agent-runtime-grants": true },
        sandboxGrantAddresses: { "made-up-payments": "10.43.0.10" },
      } as never,
      flags,
    ),
  ).rejects.toThrow(
    "flag agent-runtime-grants is on in the prod overlay but infra/catalog/flags.yaml marks it not applicable to prod (the egress gateway is part of Agent Substrate, which those environments do not run.); keep it off there (ADR 0148)",
  );
  expect(fs.readFile).not.toHaveBeenCalled();
});
