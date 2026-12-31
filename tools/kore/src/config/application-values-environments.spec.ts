import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { releaseArgs } from "../app/release.js";
import { applicationValues } from "./application-values.js";
import { fakeEnvironment, fakeRepository } from "./config-support.js";
import type { Environment } from "./types.js";

const environments = ["local", "managed-example", "nonprod", "prod", "vps"];

async function loadOverlay(name: string): Promise<Environment> {
  return JSON.parse(
    await readFile(
      new URL(
        `../../../../infra/environments/${name}/environment.yaml`,
        import.meta.url,
      ),
      "utf8",
    ),
  ) as Environment;
}

test("an environment with no applicationValues entry gives its workload install no --values argument", () => {
  const environment = fakeEnvironment({
    gateway: { name: "kore-gateway", namespace: "kore-system", port: 443 },
    platform: { domain: "kore.internal", organizationId: "platform" },
    registry: { address: "registry.kore.local:30500" },
    secrets: { storeName: "kore-store", sourceNamespace: "kore-system" },
    telemetry: { otlpEndpoint: "http://otel.kore-system:4318" },
  });
  const repository = fakeRepository({ environment });
  const args = releaseArgs(repository, "grants", "grants", "/charts/w", {
    values: applicationValues(repository, "grants"),
  });
  expect(args).toEqual(
    releaseArgs(repository, "grants", "grants", "/charts/w"),
  );
});

test.each(environments.filter((name) => name !== "local"))(
  "only the local environment may name applicationValues for grants, until its own decision",
  async (name) => {
    const environment = await loadOverlay(name);
    expect(environment.applicationValues ?? {}).not.toHaveProperty("grants");
  },
);
