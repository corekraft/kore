import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import {
  findRoot,
  helmInstalledComponents,
  loadRepository,
  platformPlan,
} from "../../src/config/index.js";
import {
  goldenPathArgs,
  recordOrganizationHostValues,
} from "../../src/platform/index.js";

const run = promisify(execFile);
const service = "undercurrent";
const digest = (character: string) => `sha256:${character.repeat(64)}`;

async function renderedHost(environmentName: string): Promise<{
  host: string;
  domain: string;
}> {
  const root = await findRoot();
  const repository = await loadRepository(environmentName);
  const { domain } = platformPlan(repository.environment);
  const component = helmInstalledComponents(repository, false).find(
    (installed) => installed.name === "kore-golden-path-delivery",
  );
  if (component === undefined) {
    throw new Error(
      `The ${environmentName} environment installs no kore-golden-path-delivery release. Check its component catalog.`,
    );
  }
  const args = goldenPathArgs(
    {
      ...repository,
      goldenPathDelivery: {
        repoURL: "https://github.com/corekraft/kore.git",
        revision: "c".repeat(40),
        environment: environmentName,
        templateImages: {
          "static-frontend": { image: "ghcr.io/o/fe", digest: digest("1") },
          "kotlin-bff": { image: "ghcr.io/o/bff", digest: digest("2") },
        },
        ingress: {
          platformDomain: domain,
          gatewayClassName: "agentgateway",
          ...recordOrganizationHostValues(repository.environment),
        },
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
  const match = /- name: ingress\.host\n\s+value: '([^']*)'/.exec(stdout);
  if (match?.[1] === undefined) {
    throw new Error(
      "The ApplicationSet renders no ingress.host value. Check the golden-path-delivery chart template.",
    );
  }
  return { host: match[1].replace("{{ .metadata.name }}", service), domain };
}

test("with the arguments goldenPathArgs returns for nonprod, the rendered host takes the platform organization", async () => {
  const { host, domain } = await renderedHost("nonprod");
  expect(host).toBe(`${service}.platform.${domain}`);
});

test("with the arguments goldenPathArgs returns for local, the rendered host keeps the record organization", async () => {
  const { host, domain } = await renderedHost("local");
  expect(host).toBe(`${service}.{{ .spec.organization }}.${domain}`);
});
