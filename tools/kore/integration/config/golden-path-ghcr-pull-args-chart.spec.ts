import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import {
  appImageGhcrPullFlag,
  findRoot,
  helmInstalledComponents,
  loadRepository,
} from "../../src/config/index.js";
import { goldenPathArgs } from "../../src/platform/index.js";

const run = promisify(execFile);
const service = "undercurrent";
const registryAddress = "registry.kore.internal:5000";
const digest = (character: string) => `sha256:${character.repeat(64)}`;

async function releaseRepository(ghcrPull: boolean): Promise<string> {
  const root = await findRoot();
  const loaded = await loadRepository("nonprod");
  const repository = {
    ...loaded,
    environment: {
      ...loaded.environment,
      features: {
        ...loaded.environment.features,
        [appImageGhcrPullFlag]: ghcrPull,
      },
    },
  };
  const component = helmInstalledComponents(repository, false).find(
    (installed) => installed.name === "kore-golden-path-delivery",
  );
  if (component === undefined) {
    throw new Error(
      "The nonprod environment installs no kore-golden-path-delivery release. Check its component catalog.",
    );
  }
  const args = goldenPathArgs(
    {
      ...repository,
      goldenPathDelivery: {
        repoURL: "https://github.com/corekraft/kore.git",
        revision: "c".repeat(40),
        environment: "nonprod",
        templateImages: {
          "static-frontend": { image: "ghcr.io/o/fe", digest: digest("1") },
          "kotlin-bff": { image: "ghcr.io/o/bff", digest: digest("2") },
        },
        ingress: {
          platformDomain: "nonprod.corekraft.ca",
          gatewayClassName: "agentgateway",
        },
        appDelivery: true,
        registryAddress,
        ...(ghcrPull ? { appImageGhcrPull: true } : {}),
      },
    },
    component,
  );
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    ...args,
  ]);
  const match = /- name: releaseRepository\n\s+value: '([^']*)'/.exec(stdout);
  if (match?.[1] === undefined) {
    throw new Error(
      "The ApplicationSet renders no releaseRepository value. Check the golden-path-delivery chart template.",
    );
  }
  return match[1].replace("{{ .metadata.name }}", service);
}

test("with appImageGhcrPull in the values, the builder's arguments render the Undercurrent release repository on ghcr.io", async () => {
  expect(await releaseRepository(true)).toBe(`ghcr.io/corekraft/${service}`);
});

test("without appImageGhcrPull in the values, the builder's arguments render the Undercurrent release repository on the registry", async () => {
  expect(await releaseRepository(false)).toBe(
    `${registryAddress}/corekraft/${service}`,
  );
});
