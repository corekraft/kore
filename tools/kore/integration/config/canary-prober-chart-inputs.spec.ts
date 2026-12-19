import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { expect, test } from "vitest";
import {
  findRoot,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import {
  helmTemplateArgs,
  withAbsoluteChart,
} from "../../src/platform/index.js";
import {
  cronJob,
  deployment,
  envValue,
  image,
  render,
  run,
  valid,
} from "./canary-prober-chart-support.js";

const localCa = ["--set", "localCa.configMap=kore-local-ca"];
const caVariable =
  '{name: NODE_EXTRA_CA_CERTS, value: "/etc/kore/local-ca/bundle.crt"}';
const caVolume = '{name: local-ca, configMap: {name: "kore-local-ca"}}';
const caMount =
  '{name: local-ca, mountPath: "/etc/kore/local-ca", readOnly: true}';
const pageAddress = "https://undercurrent.canary.kore.internal/";

async function proberInstall(platformDns: boolean): Promise<string[]> {
  const base = await loadRepository("local");
  const repository: Repository = {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, "canary-prober": true },
      componentsOff: platformDns ? [] : ["kore-platform-dns"],
    },
    approved: {
      images: [{ ...base.approved.images[0]!, name: "canary-prober", image }],
    },
  };
  const component = repository.catalog.components.find(
    ({ name }) => name === "kore-canary-prober",
  );
  assert.ok(component, "the prober is a component");
  return withAbsoluteChart(
    repository,
    component,
    helmTemplateArgs(repository, component),
  );
}

function valueArgs(args: string[]): string[] {
  return args.slice(args.indexOf("--include-crds") + 1);
}

test("with localCa.configMap set, the CronJob mounts that ConfigMap read-only and node trusts its bundle", async () => {
  const job = cronJob(await render(...valid, ...localCa));
  expect(job).toContain(caVariable);
  expect(job).toContain(caVolume);
  expect(job).toContain(caMount);
});

test("without localCa the CronJob sets no CA variable, volume or mount", async () => {
  const job = cronJob(await render(...valid));
  expect(job).not.toContain("NODE_EXTRA_CA_CERTS");
  expect(job).not.toContain("local-ca");
});

test("the log reader calls nothing, so it takes no local CA whether localCa is set or not", async () => {
  for (const args of [valid, [...valid, ...localCa]]) {
    const reader = deployment(await render(...args));
    expect(reader).not.toContain("NODE_EXTRA_CA_CERTS");
    expect(reader).not.toContain("local-ca");
  }
});

test("kore installs the prober with its approved image, the page address and the local CA, each once, and the chart renders with exactly those", async () => {
  const args = await proberInstall(true);
  expect(valueArgs(args)).toEqual([
    "--set-string",
    "localCa.configMap=kore-local-ca",
    "--set-string",
    `image=${image}`,
    "--set-string",
    `baseURL=${pageAddress}`,
  ]);
  const job = cronJob((await run("helm", args)).stdout);
  expect(job).toContain(`image: "${image}"`);
  expect(envValue(job, "CANARY_BASE_URL")).toBe(pageAddress);
  expect(job).toContain(caMount);
});

test("with platform-dns off kore hands the prober no local CA, and the chart still renders", async () => {
  const args = await proberInstall(false);
  expect(valueArgs(args).join(" ")).not.toContain("localCa");
  expect(cronJob((await run("helm", args)).stdout)).not.toContain("local-ca");
});

test("no file in the canary-prober chart names the retired flag platform-dns", async () => {
  const chart = join(await findRoot(), "infra/charts/canary-prober");
  const files = (await readdir(chart, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  const named: string[] = [];
  for (const file of files) {
    if ((await readFile(file, "utf8")).includes("platform-dns")) {
      named.push(relative(chart, file));
    }
  }
  expect(named).toStrictEqual([]);
});

test("values.schema.json describes localCa and refuses an unknown key inside it", async () => {
  const schema: unknown = JSON.parse(
    await readFile(
      join(await findRoot(), "infra/charts/canary-prober/values.schema.json"),
      "utf8",
    ),
  );
  expect(schema).toHaveProperty(
    "properties.localCa.description",
    expect.stringMatching(/\S/),
  );
  await expect(
    render(...valid, ...localCa, "--set", "localCa.key=ca.crt"),
  ).rejects.toThrow(/at '\/localCa': additional properties 'key' not allowed/);
});
