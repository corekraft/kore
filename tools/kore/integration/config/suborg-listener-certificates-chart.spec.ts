import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  enabledComponents,
  flagEntry,
  loadRepository,
  platformHelmArgs,
  requiredFlags,
  type Repository,
} from "../../src/config/index.js";
import {
  composeChartDelivery,
  helmTemplateArgs,
} from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

const flag = "suborg-gateway-listeners";
const certificateRelease = "kore-local-tls";
const local = await loadRepository("local");
const on = withFeatures({ [flag]: true });
const off = withFeatures({ [flag]: false });
const withListenerSets = withFeatures({
  [flag]: true,
  "service-listener-sets": true,
});

const canaryCertificate = `apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: suborg-listener-canary
  namespace: kore-system
  annotations:
    argocd.argoproj.io/compare-options: IgnoreExtraneous
spec:
  secretName: suborg-listener-canary-tls
  dnsNames:
    - "*.canary.kore.internal"
  issuerRef:
    kind: ClusterIssuer
    name: kore-local-ca`;

function withFeatures(features: Record<string, boolean>): Repository {
  return {
    ...local,
    environment: {
      ...local.environment,
      features: { ...local.environment.features, ...features },
    },
  };
}

function helm(args: string[]): string {
  return execFileSync("helm", args, {
    cwd: local.root,
    encoding: "utf8",
    stdio: "pipe",
  });
}

function documents(rendered: string): string[] {
  return rendered
    .split(/^---$/m)
    .map((document) => document.replace(/^# Source: .*\n/gm, "").trim())
    .filter((document) => /^kind: /m.test(document));
}

const kindOf = (document: string) => /^kind: (\S+)$/m.exec(document)?.[1];
const nameOf = (document: string) => /^ {2}name: (\S+)$/m.exec(document)?.[1];

function certificates(rendered: string): string[] {
  return documents(rendered).filter(
    (document) => kindOf(document) === "Certificate",
  );
}

function renderCertificates(repository: Repository): string[] {
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === certificateRelease,
  )!;
  return certificates(
    helm(
      withAbsoluteChart(
        repository,
        component,
        helmTemplateArgs(repository, component),
      ),
    ),
  );
}

async function deliveredValues(repository: Repository): Promise<string[]> {
  const directory = await mkdtemp(join(tmpdir(), "suborg-listener-delivery-"));
  const lock = join(directory, "platform-charts.lock.json");
  await writeFile(
    lock,
    JSON.stringify({
      version: 1,
      entries: Object.fromEntries(
        enabledComponents(repository)
          .filter((component) => component.owner === "argocd")
          .map((component) => [
            component.name,
            {
              chart: `registry.example.com/charts/${component.name}`,
              digest: `sha256:${"a".repeat(64)}`,
            },
          ]),
      ),
    }),
  );
  const composed = await composeChartDelivery(repository, lock);
  return composed.chartDelivery?.releaseValues?.[certificateRelease] ?? [];
}

async function renderDelivered(repository: Repository): Promise<string[]> {
  const directory = await mkdtemp(join(tmpdir(), "suborg-listener-values-"));
  const files: string[] = [];
  for (const [position, text] of (
    await deliveredValues(repository)
  ).entries()) {
    const file = join(directory, `${position}.yaml`);
    await writeFile(file, text);
    files.push("--values", file);
  }
  return certificates(
    helm([
      "template",
      certificateRelease,
      join(local.root, "infra/charts/platform-certificate"),
      "--namespace",
      "kore-system",
      ...files,
      "--set-string",
      "gateway.hostname=kore.internal",
    ]),
  );
}

function renderSuborgService(repository: Repository): string[] {
  const shared = platformHelmArgs(
    repository.environment,
    "kore-golden-path-delivery",
  );
  return documents(
    helm([
      "template",
      "golden-path-workload",
      join(local.root, "infra/charts/golden-path-workload"),
      "--set",
      "service=undercurrent",
      "--set",
      `frontend.image=registry.example.com/frontend@sha256:${"a".repeat(64)}`,
      "--set",
      `bff.image=registry.example.com/bff@sha256:${"b".repeat(64)}`,
      "--set",
      "ingress.host=undercurrent.canary.kore.internal",
      "--set",
      "ingress.gatewayClassName=agentgateway",
      ...shared,
    ]),
  );
}

test("suborg-gateway-listeners is a local feature that needs the shared Gateway, and the tracked local overlay turns it on", () => {
  expect(flagEntry(local.flags, flag)).toEqual({
    name: flag,
    kind: "feature",
    applies: ["local"],
    requires: ["platform-shared-gateway"],
  });
  expect(requiredFlags(local.flags, flag)).toEqual(["platform-shared-gateway"]);
  expect(local.environment.features?.[flag]).toBe(true);
});

test("with the flag off the platform certificate release renders its one Certificate and none for a suborg", () => {
  expect(renderCertificates(off).map(nameOf)).toEqual(["kore-local"]);
});

test("with the flag on the declared suborg canary gets one wildcard Certificate in kore-system from the local issuer", () => {
  const rendered = renderCertificates(on);
  expect(rendered.map(nameOf)).toEqual([
    "kore-local",
    "suborg-listener-canary",
  ]);
  expect(rendered[1]).toBe(canaryCertificate);
});

test("with service-listener-sets also on no suborg listener Certificate renders", () => {
  expect(renderCertificates(withListenerSets).map(nameOf)).toEqual([
    "kore-local",
  ]);
});

test("the release Argo CD delivers renders the same Certificate with the flag on, and none with it off or with service-listener-sets on", async () => {
  expect((await renderDelivered(on))[1]).toBe(canaryCertificate);
  expect((await renderDelivered(off)).map(nameOf)).toEqual(["kore-local"]);
  expect((await renderDelivered(withListenerSets)).map(nameOf)).toEqual([
    "kore-local",
  ]);
});

test("suborg names with no domain fail the render and name the value to set", () => {
  assert.throws(
    () =>
      helm([
        "template",
        certificateRelease,
        join(local.root, "infra/charts/platform-certificate"),
        "--set-string",
        "gateway.hostname=kore.internal",
        "--set-json",
        'suborgListeners.names=["canary"]',
      ]),
    /set suborgListeners\.domain, which kore passes as the platform domain while suborg-gateway-listeners is on/,
  );
});

test("with the flag on a canary service takes a route on the shared Gateway and no Gateway or Certificate of its own", () => {
  const rendered = renderSuborgService(on);
  const kinds = rendered.map(kindOf);
  expect(kinds).not.toContain("Gateway");
  expect(kinds).not.toContain("Certificate");
  const routes = rendered.filter(
    (document) => kindOf(document) === "HTTPRoute",
  );
  expect(routes.map(nameOf)).toEqual(["undercurrent-shared"]);
  expect(routes[0]).toContain(
    "  parentRefs:\n    - kind: Gateway\n      name: kore-gateway\n      namespace: kore-system\n",
  );
});

test("with the flag off the same canary service keeps its own Gateway, route and Certificate", () => {
  const rendered = renderSuborgService(off);
  expect(
    rendered
      .filter((document) =>
        ["Certificate", "Gateway", "HTTPRoute"].includes(kindOf(document)!),
      )
      .map((document) => `${kindOf(document)}/${nameOf(document)}`)
      .sort(),
  ).toEqual([
    "Certificate/undercurrent-tls",
    "Gateway/undercurrent",
    "HTTPRoute/undercurrent",
  ]);
});
