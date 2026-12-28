import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository, readinessGatedOff } from "../../src/config/index.js";
import type { Runner } from "../../src/runtime/index.js";
import { reconcileComponent } from "../../src/testing/index.js";
import { chart, named, records, root } from "./image-policy-render-support.js";

type Call = { command: string; args: readonly string[] };

function fakeCluster(): { runner: Runner; calls: Call[] } {
  const calls: Call[] = [];
  const runner: Runner = {
    async run(command, args) {
      calls.push({ command, args });
      return { stdout: "", stderr: "", code: 0 };
    },
  };
  return { runner, calls };
}

async function helmComponent(readiness: string[]) {
  const repository = await loadRepository("local");
  const component = repository.catalog.components.find(
    ({ kind }) => kind === "helm",
  )!;
  return {
    repository,
    component: { ...component, readiness, ownsCRDs: [], timeout: "1s" },
  };
}

test("a ClusterImagePolicy is ready once Policy Controller reports it Ready, not by a rollout", async () => {
  const { repository, component } = await helmComponent([
    "clusterimagepolicy.policy.sigstore.dev/kore-platform-images",
  ]);
  const { runner, calls } = fakeCluster();

  await reconcileComponent(repository, runner, component);

  const waits = calls
    .filter(({ command }) => command === "kubectl")
    .map(({ args }) => args.join(" "))
    .filter((call) => call.includes(" wait "));
  assert.equal(waits.length, 1);
  assert.match(
    waits[0]!,
    /wait --for=condition=Ready clusterimagepolicy\.policy\.sigstore\.dev\/kore-platform-images --timeout=1s/,
  );
  assert.ok(
    calls.every(({ args }) => !args.includes("rollout")),
    "a ClusterImagePolicy is not a workload with a rollout",
  );
});

test("the image policy component waits on its ClusterImagePolicy by fully qualified kind", async () => {
  const repository = await loadRepository("local");
  const component = repository.catalog.components.find(
    ({ name }) => name === "kore-image-policy",
  )!;
  assert.deepEqual(component.readiness, [
    "clusterimagepolicy.policy.sigstore.dev/kore-platform-images",
    "clusterimagepolicy.policy.sigstore.dev/kore-upstream-images",
    "clusterimagepolicy.policy.sigstore.dev/kore-template-images",
    "clusterimagepolicy.policy.sigstore.dev/kore-app-agent-runtime",
    "clusterimagepolicy.policy.sigstore.dev/kore-app-agent-runtime-mirror",
  ]);
  assert.deepEqual(component.readinessFlags, {
    "clusterimagepolicy.policy.sigstore.dev/kore-template-images":
      "golden-path-template-admission",
    "clusterimagepolicy.policy.sigstore.dev/kore-app-agent-runtime":
      "agent-runtime-service",
    "clusterimagepolicy.policy.sigstore.dev/kore-app-agent-runtime-mirror":
      "agent-runtime-service",
  });
  assert.deepEqual(component.readinessOffFlags, {
    "clusterimagepolicy.policy.sigstore.dev/kore-app-agent-runtime-mirror":
      "local-app-admission",
  });
});

const policyPrefix = "clusterimagepolicy.policy.sigstore.dev/";
const mirrorResource = `${policyPrefix}kore-app-agent-runtime-mirror`;

async function imagePolicy(name: string) {
  const repository = await loadRepository(name);
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === "kore-image-policy",
  )!;
  return { repository, component };
}

test("kore-local with local-app-admission and agent-runtime-service on waits on each policy its chart renders, and not on the mirror policy", async () => {
  const { repository, component } = await imagePolicy("local");
  const environment = {
    ...repository.environment,
    features: {
      ...repository.environment.features,
      "local-app-admission": true,
      "agent-runtime-service": true,
    },
  };
  const waited = component.readiness.filter(
    (resource) => !readinessGatedOff(environment, component, resource),
  );
  assert.ok(!waited.includes(mirrorResource));
  const rendered = execFileSync(
    "helm",
    [
      "template",
      "kore-image-policy",
      chart,
      "-f",
      join(root, "infra/environments/local/values/image-policy.yaml"),
      "--set-string",
      "platform.registry.address=registry.example:5000",
      "--set",
      "features.local-app-admission=true",
      "--set",
      "features.agent-runtime-service=true",
      ...records([]),
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  for (const resource of waited) {
    const name = resource.slice(policyPrefix.length);
    assert.ok(named(rendered, name), `${name} is waited on, so it must render`);
  }
});

test("nonprod and prod keep the wait on the mirror policy while agent-runtime-service is on", async () => {
  for (const name of ["nonprod", "prod"]) {
    const { repository, component } = await imagePolicy(name);
    const environment = {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "agent-runtime-service": true,
      },
    };
    assert.ok(component.readiness.includes(mirrorResource), name);
    assert.equal(
      readinessGatedOff(environment, component, mirrorResource),
      false,
      name,
    );
  }
});
