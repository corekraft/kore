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
const flag = "app-host-platform-organization";
const digest = (character: string) => `sha256:${character.repeat(64)}`;

async function renderedHost(
  environmentName: string,
  flagOn: boolean,
): Promise<{
  host: string;
  domain: string;
}> {
  const root = await findRoot();
  const loaded = await loadRepository(environmentName);
  const repository = {
    ...loaded,
    environment: {
      ...loaded.environment,
      features: {
        ...loaded.environment.features,
        [flag]: flagOn,
      },
    },
  };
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

test("with app-host-platform-organization on, the nonprod rendered host takes the platform organization", async () => {
  const { host, domain } = await renderedHost("nonprod", true);
  expect(host).toBe(`${service}.platform.${domain}`);
});

test("with app-host-platform-organization off, the nonprod rendered host keeps the record organization", async () => {
  const { host, domain } = await renderedHost("nonprod", false);
  expect(host).toBe(`${service}.{{ .spec.organization }}.${domain}`);
});

test("with app-host-platform-organization off, the local rendered host keeps the record organization", async () => {
  const { host, domain } = await renderedHost("local", false);
  expect(host).toBe(`${service}.{{ .spec.organization }}.${domain}`);
});

test("the nonprod overlay turns app-host-platform-organization on, and the prod overlay keeps it off", async () => {
  const expected = { nonprod: true, prod: false };
  for (const [name, value] of Object.entries(expected)) {
    const { environment } = await loadRepository(name);
    expect(environment.features?.[flag], name).toBe(value);
  }
});
