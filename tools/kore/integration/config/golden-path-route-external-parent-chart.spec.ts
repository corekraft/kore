import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const flag = "app-route-external-parent";
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
  },
});
const sharedGateway = [
  "--set-string",
  "ingress.sharedGateway.name=kore-gateway",
  "--set-string",
  "ingress.sharedGateway.namespace=kore-system",
  "--set-string",
  "ingress.sharedGateway.domain=platform.kore.example",
];
const externalParent = [
  "--set-string",
  "ingress.sharedGateway.externalParent.name=kore-gateway-external",
  "--set-string",
  "ingress.sharedGateway.externalParent.namespace=kore-system",
];

async function helm(chart: string, ...set: string[]) {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    chart,
    join(root, "infra/charts", chart),
    ...set,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

async function sharedRoute(...set: string[]) {
  const docs = await helm(
    "golden-path-workload",
    "--set",
    "service=auth",
    "--set",
    `frontend.image=ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`,
    "--set",
    `bff.image=ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`,
    "--set-string",
    "ingress.host=auth.platform.kore.example",
    "--set-string",
    "ingress.gatewayClassName=agentgateway",
    ...sharedGateway,
    ...set,
  );
  const route = docs.find((doc) => doc.includes("name: auth-shared"));
  expect(route).toBeDefined();
  return route as string;
}

async function json(path: string) {
  return JSON.parse(await readFile(join(await findRoot(), path), "utf8"));
}

test("with app-route-external-parent off the shared route names only the internal Gateway", async () => {
  const route = await sharedRoute();
  expect(route).toContain("name: kore-gateway\n");
  expect(route).not.toContain("kore-gateway-external");
  expect(route).not.toContain("sectionName");
});

test("with app-route-external-parent on the shared route also names https-platform of kore-gateway-external", async () => {
  const route = await sharedRoute(...externalParent);
  expect(route).toContain("name: kore-gateway\n");
  expect(route).toContain(
    "- kind: Gateway\n      name: kore-gateway-external\n      namespace: kore-system\n      sectionName: https-platform",
  );
});

test("the delivery chart passes the external parent to each Application only when kore hands it one", async () => {
  const set = [
    "--set",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set",
    `revision=${"c".repeat(40)}`,
    "--set",
    "environment=nonprod",
    "--set-json",
    `templateImages=${lockEntries}`,
    "--set-string",
    "ingress.platformDomain=kore.example",
    "--set-string",
    "ingress.gatewayClassName=agentgateway",
    ...sharedGateway,
  ];
  const [off] = await helm("golden-path-delivery", ...set);
  const [on] = await helm("golden-path-delivery", ...set, ...externalParent);
  expect(off).not.toContain("externalParent");
  expect(on).toContain(
    '- name: ingress.sharedGateway.externalParent.name\n              value: "kore-gateway-external"',
  );
  expect(on).toContain(
    '- name: ingress.sharedGateway.externalParent.namespace\n              value: "kore-system"',
  );
});

test("the catalog declares app-route-external-parent for nonprod and prod, needing the static listener and app-delivery", async () => {
  const catalog = await json("infra/catalog/flags.yaml");
  expect(
    catalog.flags.find((entry: { name: string }) => entry.name === flag),
  ).toMatchObject({
    kind: "feature",
    applies: ["nonprod", "prod"],
    requires: ["external-gateway-static-listener", "app-delivery"],
  });
});

test.each(["local", "vps", "managed-example"])(
  "the %s overlay keeps app-route-external-parent off",
  async (environment) => {
    const overlay = await json(
      `infra/environments/${environment}/environment.yaml`,
    );
    expect(overlay.features[flag] ?? false).toBe(false);
  },
);

test.each(["nonprod", "prod"])(
  "the %s overlay turns app-route-external-parent on",
  async (environment) => {
    const overlay = await json(
      `infra/environments/${environment}/environment.yaml`,
    );
    expect(overlay.features[flag]).toBe(true);
  },
);
