import { expect, test } from "vitest";
import {
  enabledComponents,
  loadRepository,
  validateRepository,
  type Repository,
} from "../../src/config/index.js";
import { rendered } from "./agent-runtime-component-support.js";
import { rejectionOf, withFeatures } from "./flag-manifest-support.js";

const substrateFlags = [
  "agent-runtime-images",
  "agent-runtime-service",
  "agent-substrate",
  "local-app-admission",
  "local-substrate-opening",
];

const localValues = ["kore-agent-runtime", "kore-agent-substrate"] as const;

const needsReleaseAsset = [
  "kore-config-delivery",
  "kore-golden-path-delivery",
] as const;

const renderable = (component: { kind: string; name: string }): boolean =>
  component.kind === "local-chart" &&
  !(needsReleaseAsset as readonly string[]).includes(component.name);

const reasonOf = (error: unknown): string => {
  const stderr = (error as { stderr?: unknown }).stderr;
  return typeof stderr === "string" ? stderr.trim() : (error as Error).message;
};

async function kubeLocalWithSubstrate(): Promise<Repository> {
  const { environment } = await loadRepository("local");
  const on = Object.fromEntries(substrateFlags.map((flag) => [flag, true]));
  return withFeatures("local", { ...environment.features, ...on });
}

test("with the substrate flags on, kore-local passes validation", async () => {
  await validateRepository(await kubeLocalWithSubstrate());
});

test("with the substrate flags on, every local chart that kore-local enables renders, except the two that need a release asset, and a chart that does not render is named", async () => {
  const repository = await kubeLocalWithSubstrate();
  const failures: string[] = [];
  for (const component of enabledComponents(repository)) {
    if (!renderable(component)) {
      continue;
    }
    try {
      await rendered(repository, component.name);
    } catch (error) {
      failures.push(`${component.name}: ${reasonOf(error)}`);
    }
  }
  expect(failures).toEqual([]);
}, 180_000);

test("with the substrate flags off, kore-local renders each local chart the same with or without its own agent values", async () => {
  const repository = await loadRepository("local");
  const componentValues = Object.fromEntries(
    Object.entries(repository.environment.componentValues ?? {}).filter(
      ([name]) => !(localValues as readonly string[]).includes(name),
    ),
  );
  const without: Repository = {
    ...repository,
    environment: { ...repository.environment, componentValues },
  };
  for (const component of enabledComponents(repository)) {
    if (!renderable(component)) {
      continue;
    }
    expect(await rendered(repository, component.name), component.name).toEqual(
      await rendered(without, component.name),
    );
  }
}, 180_000);

test("the agent-runtime and substrate flags keep their values in each overlay: off in kore-local, and as they are today elsewhere", async () => {
  const expected: Record<string, Record<string, boolean | undefined>> = {
    local: {
      "agent-runtime-images": false,
      "agent-runtime-service": false,
      "agent-substrate": false,
      "local-app-admission": false,
      "local-substrate-opening": false,
    },
    nonprod: {
      "agent-runtime-images": false,
      "agent-runtime-service": true,
      "agent-substrate": true,
      "local-app-admission": undefined,
      "local-substrate-opening": undefined,
    },
    prod: {
      "agent-runtime-images": false,
      "agent-runtime-service": false,
      "agent-substrate": false,
      "local-app-admission": undefined,
      "local-substrate-opening": undefined,
    },
  };
  for (const [name, flags] of Object.entries(expected)) {
    const { environment } = await loadRepository(name);
    for (const [flag, value] of Object.entries(flags)) {
      expect(environment.features?.[flag], `${name} ${flag}`).toBe(value);
    }
  }
});

test("a local cluster of another name refuses the agent-runtime and substrate flags, and names the cluster to use", async () => {
  const repository = await kubeLocalWithSubstrate();
  const other: Repository = {
    ...repository,
    environment: {
      ...repository.environment,
      k3d: { ...repository.environment.k3d!, clusterName: "kore-other" },
    },
  };
  const message = await rejectionOf(other);
  for (const flag of ["agent-runtime-service", "agent-substrate"]) {
    expect(message).toContain(
      `flag ${flag} is on in the local environment, but its k3d cluster is kore-other; only the kore-local cluster takes ${flag}.`,
    );
  }
});

test("kore-nonprod keeps its own agent values, and kore-prod names none of the agent values", async () => {
  const nonprod = (await loadRepository("nonprod")).environment.componentValues;
  expect(nonprod?.["kore-agent-runtime"]).toEqual([
    "infra/environments/nonprod/values/agent-runtime.yaml",
  ]);
  expect(nonprod?.["kore-agent-substrate"]).toEqual([
    "infra/environments/nonprod/values/agent-substrate.yaml",
    "infra/environments/nonprod/values/mirror/agent-substrate.yaml",
  ]);
  const prod = (await loadRepository("prod")).environment.componentValues;
  for (const name of localValues) {
    expect(prod?.[name], name).toBeUndefined();
  }
});

test("kore-local names its own agent values, and no other overlay names them", async () => {
  const { environment } = await loadRepository("local");
  expect(environment.componentValues?.["kore-agent-runtime"]).toEqual([
    "infra/environments/local/values/agent-runtime.yaml",
  ]);
  expect(environment.componentValues?.["kore-agent-substrate"]).toEqual([
    "infra/environments/local/values/agent-substrate.yaml",
  ]);
  for (const overlay of ["vps", "managed-example"]) {
    const other = (await loadRepository(overlay)).environment.componentValues;
    for (const name of localValues) {
      expect(other?.[name], `${overlay} ${name}`).toBeUndefined();
    }
  }
});
