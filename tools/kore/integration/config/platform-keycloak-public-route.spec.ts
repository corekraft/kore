import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  featureHelmArgs,
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";
import { localPlatform } from "../local-platform-support.js";

const run = promisify(execFile);
const publicRouteFlag = "keycloak-public-route";
const publicRouteOn = ["--set", `features.${publicRouteFlag}=true`];
const environments = ["local", "vps", "managed-example", "nonprod", "prod"];

async function render(set: string[] = [], chart?: string): Promise<string> {
  const root = await findRoot();
  const repository = await loadRepository("local");
  const { stdout } = await run("helm", [
    "template",
    "kore-platform-keycloak",
    chart ?? join(root, "infra/charts/platform-keycloak"),
    "--namespace",
    "keycloak",
    ...platformHelmArgs(repository.environment, "kore-platform-keycloak"),
    ...set,
  ]);
  return stdout;
}

const documents = (rendered: string): string[] =>
  rendered.split(/^---$/m).filter((part) => part.trim() !== "");

const publicRouteDocument = (rendered: string): string | undefined =>
  documents(rendered).find((part) => /^ {2}name: keycloak-public$/m.test(part));

test("with keycloak-public-route off, no public route renders, and the render is the same as with the flag set to false", async () => {
  const unset = await render();
  const off = await render(["--set", `features.${publicRouteFlag}=false`]);
  assert.equal(off, unset);
  assert.equal(publicRouteDocument(unset), undefined);
});

test("with keycloak-public-route off, the render is identical to the render of the chart without the public route template, which is the chart before this change", async () => {
  const root = await findRoot();
  const before = await mkdtemp(join(tmpdir(), "platform-keycloak-before-"));
  try {
    await cp(join(root, "infra/charts/platform-keycloak"), before, {
      recursive: true,
    });
    await rm(join(before, "templates", "route-public.yaml"));
    assert.equal(await render(), await render([], before));
  } finally {
    await rm(before, { recursive: true, force: true });
  }
});

test("with keycloak-public-route on, the render adds only the public route, so every other document stays byte-identical to the flag-off render", async () => {
  const off = documents(await render());
  const on = documents(await render(publicRouteOn));
  assert.deepEqual(
    on.filter((part) => publicRouteDocument(part) === undefined),
    off,
  );
  assert.equal(on.length, off.length + 1);
});

test("the environment's feature value reaches the chart as features.keycloak-public-route, so the public route renders when the environment turns the flag on", async () => {
  const args = featureHelmArgs({ features: { [publicRouteFlag]: true } });
  assert.deepEqual(args, publicRouteOn);
  assert.ok(publicRouteDocument(await render(args)));
});

test("the flag is off in every environment overlay but prod, which turns it on, so only prod renders the public route", async () => {
  for (const name of environments) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.[publicRouteFlag] === true,
      name === "prod",
      `the ${name} overlay turns ${publicRouteFlag} on`,
    );
  }
});

test("the public route attaches to the external Gateway's https-platform listener and reaches only the Keycloak service, on its allow-listed path prefixes", async () => {
  const { domain } = await localPlatform();
  const route = publicRouteDocument(await render(publicRouteOn));
  assert.equal(
    route
      ?.split("\n")
      .filter((line) => line.trim() !== "" && !line.startsWith("# Source:"))
      .join("\n"),
    [
      "apiVersion: gateway.networking.k8s.io/v1",
      "kind: HTTPRoute",
      "metadata:",
      "  name: keycloak-public",
      "  namespace: keycloak",
      "spec:",
      "  parentRefs:",
      "    - kind: Gateway",
      "      name: kore-gateway-external",
      "      namespace: kore-system",
      "      sectionName: https-platform",
      "  hostnames:",
      `    - "keycloak.platform.${domain}"`,
      "  rules:",
      "    - matches:",
      "        - path:",
      "            type: PathPrefix",
      "            value: /realms/platform",
      "        - path:",
      "            type: PathPrefix",
      "            value: /resources",
      "      backendRefs:",
      "        - name: keycloak-service",
      "          port: 8080",
    ].join("\n"),
  );
});

test("refuses an allow list that names /admin, and names the refused path", async () => {
  await assert.rejects(
    render([
      ...publicRouteOn,
      "--set",
      "publicGateway.pathPrefixes={/realms/platform,/admin}",
    ]),
    /publicGateway\.pathPrefixes names \/admin/,
  );
});

test("refuses an allow list that names the master realm, which holds the administrator's sign-in", async () => {
  await assert.rejects(
    render([
      ...publicRouteOn,
      "--set",
      "publicGateway.pathPrefixes={/realms/platform,/realms/master}",
    ]),
    /publicGateway\.pathPrefixes names \/realms\/master/,
  );
});

test("refuses an allow list that names /realms, because that prefix covers the master realm", async () => {
  await assert.rejects(
    render([
      ...publicRouteOn,
      "--set",
      "publicGateway.pathPrefixes={/realms/platform,/realms}",
    ]),
    /publicGateway\.pathPrefixes names \/realms, which covers the refused path \/realms\/master/,
  );
});

test("refuses an allow list that names /realms/, because the trailing slash still covers the master realm", async () => {
  await assert.rejects(
    render([
      ...publicRouteOn,
      "--set",
      "publicGateway.pathPrefixes={/realms/platform,/realms/}",
    ]),
    /publicGateway\.pathPrefixes names \/realms\/, which covers the refused path \/realms\/master/,
  );
});
