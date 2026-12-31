import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { argsFingerprint } from "../platform/index.js";
import type { Runner } from "../runtime/index.js";
import { fakeImage, fakeRepository } from "./app-support.js";
import { installResources, installWorkload, type Charts } from "./install.js";

const image = fakeImage();
const relativeValues = "infra/environments/local/values/grants.yaml";
let roots: string[] = [];

async function scratchRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "kore-install-values-"));
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(
    roots.map((root) => rm(root, { recursive: true, force: true })),
  );
  roots = [];
});

async function setup(content: string) {
  const root = await scratchRoot();
  const valuesPath = join(root, relativeValues);
  await mkdir(join(root, "infra/environments/local/values"), {
    recursive: true,
  });
  await writeFile(valuesPath, content);
  const repository = fakeRepository(
    {
      registry: { address: "registry.kore.local:30500" },
      applicationValues: { grants: [relativeValues] },
    },
    root,
  );
  const charts: Charts = {
    resources: join(root, "apps/grants/charts/resources"),
    workload: join(root, "apps/grants/charts/workload"),
  };
  return { root, valuesPath, repository, charts };
}

function deploymentRunner() {
  let deployed: string | undefined;
  const upgrades: string[][] = [];
  const run = vi.fn<Runner["run"]>(async (command, args) => {
    if (command !== "helm") {
      throw new Error(`unexpected command ${command}`);
    }
    if (args[0] === "history") {
      return {
        stdout: JSON.stringify(
          deployed === undefined
            ? []
            : [{ status: "deployed", description: deployed }],
        ),
        stderr: "",
        code: 0,
      };
    }
    if (args[0] === "upgrade") {
      const description = args[args.indexOf("--description") + 1];
      if (description === undefined) {
        throw new Error("helm upgrade has no description");
      }
      deployed = description;
      upgrades.push([...args]);
      return { stdout: "", stderr: "", code: 0 };
    }
    throw new Error(`unexpected helm command ${args[0]}`);
  });
  return { runner: { run } as Runner, upgrades, deployed: () => deployed };
}

test("a workload's values argument is the absolute path below repository.root from a working folder outside it", async () => {
  const { root, repository, charts } = await setup("replicas: 1\n");
  const deployment = deploymentRunner();
  await installWorkload(repository, deployment.runner, "grants", charts, {
    image,
  });
  const upgrade = deployment.upgrades[0]!;
  const valuesArg = upgrade[upgrade.indexOf("--values") + 1]!;
  expect(isAbsolute(valuesArg)).toBe(true);
  expect(valuesArg).toBe(join(root, relativeValues));
});

test("a changed values file changes the workload fingerprint, so the install runs again", async () => {
  const { valuesPath, repository, charts } = await setup("replicas: 1\n");
  const deployment = deploymentRunner();
  await installWorkload(repository, deployment.runner, "grants", charts, {
    image,
  });
  const first = deployment.deployed();
  await writeFile(valuesPath, "replicas: 2\n");
  await installWorkload(repository, deployment.runner, "grants", charts, {
    image,
  });
  const second = deployment.deployed();
  expect(deployment.upgrades).toHaveLength(2);
  expect(second).not.toBe(first);
});

test("an unchanged values file keeps its content fingerprint, so the install skips again", async () => {
  const { root, repository, charts } = await setup("replicas: 1\n");
  const deployment = deploymentRunner();
  await installWorkload(repository, deployment.runner, "grants", charts, {
    image,
  });
  const firstUpgrade = deployment.upgrades[0]!;
  const firstDescription = deployment.deployed();
  const argsForFingerprint = firstUpgrade
    .slice(0, firstUpgrade.indexOf("--description"))
    .map((arg, index, all) => {
      if (arg === charts.workload) {
        return relative(root, arg);
      }
      if (all[index - 1] === "--values" && !isAbsolute(arg)) {
        return join(root, arg);
      }
      return arg;
    });
  expect(firstDescription).toBe(
    argsFingerprint(argsForFingerprint, charts.workload),
  );
  await installWorkload(repository, deployment.runner, "grants", charts, {
    image,
  });
  expect(deployment.upgrades).toHaveLength(1);
  expect(deployment.deployed()).toBe(firstDescription);
});

test("only the workload release reads the application's values files, and the resources release does not", async () => {
  const values = ["infra/environments/local/values/reference.yaml"];
  const withValues = fakeRepository({
    registry: { address: "registry.kore.local:30500" },
    applicationValues: { reference: values },
  });
  const charts: Charts = {
    resources: "/repo/apps/reference/charts/resources",
    workload: "/repo/apps/reference/charts/workload",
  };
  const deployment = deploymentRunner();
  await installResources(withValues, deployment.runner, "reference", charts);
  await installWorkload(withValues, deployment.runner, "reference", charts, {
    image,
  });
  expect(deployment.upgrades).toHaveLength(2);
  const resources = deployment.upgrades[0]!;
  const workload = deployment.upgrades[1]!;
  expect(resources).not.toContain("--values");
  expect(workload).toContain("--values");
  expect(workload[workload.indexOf("--values") + 1]).toBe(
    "/repo/infra/environments/local/values/reference.yaml",
  );
});
