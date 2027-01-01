import { expect, test, vi } from "vitest";
import { bindCrossplaneSecrets } from "../../src/app/index.js";
import { loadRepository } from "../../src/config/index.js";
import type { Runner } from "../../src/runtime/index.js";

function fakeRunner() {
  const run = vi.fn<Runner["run"]>(async () => ({
    stdout: "",
    stderr: "",
    code: 0,
  }));
  return { run, runner: { run } satisfies Runner };
}

test("Crossplane's Secret role is bound in grants, the application namespace of the grants certificate", async () => {
  const repository = await loadRepository("local");
  const { run, runner } = fakeRunner();

  await bindCrossplaneSecrets(repository, runner, "grants");

  expect(run).toHaveBeenCalledTimes(1);
  expect(
    JSON.parse(run.mock.calls[0]?.[2]?.input ?? "{}").metadata,
  ).toEqual({ name: "crossplane-postgresql-secrets", namespace: "grants" });
});

test.each([
  "keycloak",
  "openbao",
  "agent-runtime--nonprod",
  "kore-system",
  "kube-node-lease",
])(
  "Crossplane's Secret role is refused in the platform namespace %s of the real catalog or a fixed system namespace",
  async (namespace) => {
    const repository = await loadRepository("local");
    const { run, runner } = fakeRunner();

    await expect(
      bindCrossplaneSecrets(repository, runner, namespace),
    ).rejects.toThrow(
      `refusing to grant Crossplane Secret access in platform namespace ${namespace}; only application namespaces are bound`,
    );
    expect(run).not.toHaveBeenCalled();
  },
);
