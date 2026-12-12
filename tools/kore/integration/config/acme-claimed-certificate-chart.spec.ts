import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { withoutSourceHeaders } from "./golden-source-headers-support.js";

const run = promisify(execFile);
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const chart = "infra/charts/golden-path-workload";
const golden =
  "tools/kore/integration/config/fixtures/golden-path-workload-default.golden.yaml";
const suborg = "shop";
const workload = [
  "--set",
  "service=auth",
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
];
const names = ["pay.example.net", "shop.example.org"];
const namesSet = [
  "--set-json",
  `externalCertificates.names=${JSON.stringify(names)}`,
];
const edge = (gateway: "internal" | "external", publicNames: string[]) => [
  "--set",
  "ingress.host=auth.shop.example.org",
  "--set",
  "ingress.gatewayClassName=agentgateway",
  "--set",
  `ingress.gateway=${gateway}`,
  "--set-json",
  `ingress.names=${JSON.stringify({ internal: "auth.shop.internal.example.org", public: publicNames })}`,
  "--set",
  "ingress.internalGateway.name=kore-gateway",
  "--set",
  "ingress.internalGateway.namespace=kore-system",
  "--set",
  "ingress.externalGateway.name=kore-gateway-external",
  "--set",
  "ingress.externalGateway.namespace=kore-system",
  "--set",
  `ingress.internalListenerSet.namespace=${suborg}`,
];
const claimed = [
  ...namesSet,
  "--set",
  "externalCertificates.issuer=letsencrypt-staging",
];
const claimedOnExternal = [...edge("external", names), ...claimed];
const flagOn = ["--set", "features.service-listener-sets=true"];
const flagOff = ["--set", "features.service-listener-sets=false"];

async function render(namespace: string | undefined, ...set: string[]) {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, chart),
    ...(namespace === undefined ? [] : ["--namespace", namespace]),
    ...workload,
    ...set,
  ]);
  return stdout;
}

const certificates = (stdout: string) =>
  stdout
    .split("\n---\n")
    .filter((doc) => /^kind: Certificate$/m.test(doc))
    .map((doc) => doc.replace(/^# Source: .*\n/gm, "").trimEnd());

const certificateFor = (stdout: string, host: string) =>
  certificates(stdout).filter((doc) => doc.includes(`- "${host}"`));

test("each claimed foreign name gets one Certificate of its own, named for the service and the name, with the HTTP-01 solver label and the given issuer", async () => {
  const rendered = await render(suborg, ...claimedOnExternal, ...flagOn);
  assert.deepEqual(certificateFor(rendered, "pay.example.net"), [
    `apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: auth-external-fe743658
  labels:
    app.kubernetes.io/part-of: auth
    platform.kore.dev/acme-challenge: "http01"
spec:
  secretName: auth-external-fe743658-tls
  dnsNames:
    - "pay.example.net"
  issuerRef:
    kind: ClusterIssuer
    name: letsencrypt-staging`,
  ]);
  assert.equal(certificates(rendered).length, 2);
});

test("a Certificate names only its own claimed name, never a wildcard, and carries no namespace, so it lands in the release namespace", async () => {
  const rendered = await render(suborg, ...claimedOnExternal, ...flagOn);
  for (const document of certificates(rendered)) {
    assert.equal(document.includes("*"), false);
    assert.equal(document.includes("namespace:"), false);
    assert.equal(/^\s+- "/m.test(document), true);
    assert.equal(document.match(/^\s+- "/gm)?.length, 1);
  }
});

test("with names but no issuer, no Certificate renders", async () => {
  const rendered = await render(suborg, ...namesSet, ...flagOn);
  expect(certificates(rendered)).toEqual([]);
});

test("with service-listener-sets off, claimed names and an issuer render no Certificate", async () => {
  const absent = await render(suborg, ...claimed);
  expect(certificates(absent)).toEqual([]);
  const off = await render(suborg, ...claimed, ...flagOff);
  expect(certificates(off)).toEqual([]);
});

test("with service-listener-sets on, a claimed name on an internal service renders no Certificate", async () => {
  const rendered = await render(suborg, ...edge("internal", []), ...claimed, ...flagOn);
  expect(certificates(rendered)).toEqual([]);
});

test("a wildcard claimed name renders no Certificate, and its sibling still gets one", async () => {
  const wildcard = ["*.example.net", "pay.example.net"];
  const rendered = await render(
    suborg,
    ...edge("external", wildcard),
    "--set-json",
    `externalCertificates.names=${JSON.stringify(wildcard)}`,
    "--set",
    "externalCertificates.issuer=letsencrypt-staging",
    ...flagOn,
  );
  expect(certificates(rendered).length).toBe(1);
  expect(certificateFor(rendered, "pay.example.net").length).toBe(1);
  expect(certificates(rendered).some((document) => document.includes("*"))).toBe(false);
});

test("with the values absent, the render is byte-identical to main's default render", async () => {
  const rendered = await render(undefined);
  assert.equal(
    withoutSourceHeaders(rendered).trimEnd(),
    withoutSourceHeaders(
      await readFile(join(await findRoot(), golden), "utf8"),
    ).trimEnd(),
  );
  expect(rendered).not.toContain("kind: Certificate");
});
