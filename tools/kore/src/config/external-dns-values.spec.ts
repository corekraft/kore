import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "./config.js";
import { componentGatedOff } from "./features.js";

const valuesPath = "infra/environments/common/values/external-dns.yaml";

type GatedComponent = { featureFlag?: string; values: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return (
    isRecord(value) &&
    Object.values(value).every((entry) => typeof entry === "string")
  );
}

function isGatedComponent(value: unknown): value is GatedComponent {
  return (
    isRecord(value) &&
    (value["featureFlag"] === undefined ||
      typeof value["featureFlag"] === "string") &&
    Array.isArray(value["values"]) &&
    value["values"].every((path) => typeof path === "string")
  );
}

async function readRepositoryJson(path: string): Promise<unknown> {
  const parsed: unknown = JSON.parse(
    await readFile(join(await findRoot(), path), "utf8"),
  );
  return parsed;
}

async function externalDnsValues(): Promise<Record<string, unknown>> {
  const values = await readRepositoryJson(valuesPath);
  if (!isRecord(values)) {
    throw new Error(`${valuesPath} is not an object`);
  }
  return values;
}

async function externalDnsExtraArgs(): Promise<Record<string, unknown>> {
  const extraArgs = (await externalDnsValues())["extraArgs"];
  if (!isRecord(extraArgs)) {
    throw new Error(
      `${valuesPath} extraArgs must be a JSON object of argument names to values; write extraArgs as one object in that file`,
    );
  }
  return extraArgs;
}

async function externalDnsComponent(): Promise<GatedComponent> {
  const catalog = await readRepositoryJson("infra/catalog/components.yaml");
  const components = isRecord(catalog) ? catalog["components"] : undefined;
  const component = Array.isArray(components)
    ? components.find(
        (entry) => isRecord(entry) && entry["name"] === "external-dns",
      )
    : undefined;
  if (!isGatedComponent(component)) {
    throw new Error("the catalog has no external-dns component with values");
  }
  return component;
}

async function renderedPodAnnotations(
  features: Record<string, boolean>,
): Promise<Record<string, string> | undefined> {
  const component = await externalDnsComponent();
  if (
    componentGatedOff({ features }, { ...component, name: "external-dns" })
  ) {
    return undefined;
  }
  const annotations = (await externalDnsValues())["podAnnotations"];
  if (annotations !== undefined && !isStringRecord(annotations)) {
    throw new Error(`${valuesPath} podAnnotations are not string pairs`);
  }
  return annotations;
}

test("with the external-dns flag on, the values file carries the Prometheus scrape annotation and port 7979 on the pod", async () => {
  expect(await renderedPodAnnotations({ "external-dns": true })).toEqual({
    "prometheus.io/scrape": "true",
    "prometheus.io/port": "7979",
  });
});

test("with the external-dns flag off, no pod annotation is rendered, so the scrape annotation is absent", async () => {
  expect(
    await renderedPodAnnotations({ "external-dns": false }),
  ).toBeUndefined();
  expect(await renderedPodAnnotations({})).toBeUndefined();
});

test("the values file reaches Helm only through the external-dns component, which its featureFlag gates", async () => {
  const component = await externalDnsComponent();
  expect(component.featureFlag).toBe("external-dns");
  expect(component.values).toContain(valuesPath);
});

test("no ServiceMonitor is rendered: the values file sets none and the scrape is the pod annotation", async () => {
  const values = await externalDnsValues();
  expect(values).not.toHaveProperty("serviceMonitor");
  expect(JSON.stringify(values)).not.toMatch(/serviceMonitor/i);
});

test("the controller reads ListenerSets with the gateway-listener-sets argument, and keeps its label filter and minimum TTL", async () => {
  expect(await externalDnsExtraArgs()).toMatchObject({
    "gateway-listener-sets": true,
    "gateway-label-filter": "platform.kore.dev/gateway=external",
    "min-ttl": "300",
  });
});

test("the chart's ClusterRole grants the controller get, list and watch on ListenerSets through rbac.additionalPermissions", async () => {
  const rbac = (await externalDnsValues())["rbac"];
  expect(rbac).toEqual({
    additionalPermissions: [
      {
        apiGroups: ["gateway.networking.k8s.io"],
        resources: ["listenersets"],
        verbs: ["get", "list", "watch"],
      },
    ],
  });
});
