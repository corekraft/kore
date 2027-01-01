import { expect, test, vi } from "vitest";
import { bindCrossplaneSecrets } from "../../src/app/index.js";
import { loadRepository, type Repository } from "../../src/config/index.js";
import type { Runner } from "../../src/runtime/index.js";

function withGrantsServiceOn(repository: Repository): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "grants-service": true,
      },
    },
  };
}

test("Crossplane's Secret role is bound in grants while grants-service is on, and refused in the platform namespaces of the real catalog", async () => {
  const repository = withGrantsServiceOn(await loadRepository("local"));
  const run = vi.fn<Runner["run"]>(async () => ({
    stdout: "",
    stderr: "",
    code: 0,
  }));
  const runner = { run } satisfies Runner;

  await bindCrossplaneSecrets(repository, runner, "grants");
  expect(JSON.parse(run.mock.calls[0]?.[2]?.input ?? "{}").metadata).toEqual({
    name: "crossplane-postgresql-secrets",
    namespace: "grants",
  });

  for (const namespace of ["keycloak", "openbao", "agent-runtime--nonprod"]) {
    await expect(
      bindCrossplaneSecrets(repository, runner, namespace),
    ).rejects.toThrow(
      `refusing to grant Crossplane Secret access in platform namespace ${namespace}; only application namespaces are bound`,
    );
  }
  expect(run).toHaveBeenCalledTimes(1);
});

test("Crossplane's Secret role is refused in grants while grants-service is off in the local environment as loaded", async () => {
  const repository = await loadRepository("local");
  const run = vi.fn<Runner["run"]>(async () => ({
    stdout: "",
    stderr: "",
    code: 0,
  }));
  const runner = { run } satisfies Runner;

  await expect(
    bindCrossplaneSecrets(repository, runner, "grants"),
  ).rejects.toThrow(
    "refusing to grant Crossplane Secret access in platform namespace grants; only application namespaces are bound",
  );
  expect(run).not.toHaveBeenCalled();
});
