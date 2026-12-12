import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const chart = `${root}infra/charts/platform-dns`;
const nonprodValues = `${root}infra/environments/nonprod/values/platform-dns.yaml`;
const prodValues = `${root}infra/environments/prod/values/platform-dns.yaml`;
const fixedService = "features.platform-dns-fixed-service=true";

function render(args: string[]): string {
  return execFileSync(
    "helm",
    ["template", "kore-platform-dns", chart, ...args],
    {
      cwd: root,
      encoding: "utf8",
    },
  );
}

function rewriteTo(zone: string, service: string): string {
  return `name regex ^(.+\\.)?${zone.replaceAll(".", "\\.")}\\.$ ${service}.kore-system.svc.cluster.local.`;
}

test("with the flag on and serviceName set, the rewrite for zone corekraft.ca names the Gateway Service in serviceName", () => {
  const out = render([
    "--set",
    fixedService,
    "--set-string",
    "zone=corekraft.ca",
    "--set-string",
    "gateway.serviceName=kore-gateway-istio",
  ]);
  assert.ok(out.includes(rewriteTo("corekraft.ca", "kore-gateway-istio")), out);
});

test("with the flag on and serviceName set, the rewrite for zone nonprod.corekraft.ca names the Gateway Service in serviceName", () => {
  const out = render([
    "--set",
    fixedService,
    "--set-string",
    "zone=nonprod.corekraft.ca",
    "--set-string",
    "gateway.serviceName=kore-gateway-istio",
  ]);
  assert.ok(
    out.includes(rewriteTo("nonprod.corekraft.ca", "kore-gateway-istio")),
    out,
  );
});

test("with the flag off, serviceName is ignored and the render names the Gateway Service the lookup finds, as today", () => {
  const withServiceName = render([
    "--set-string",
    "zone=corekraft.ca",
    "--set-string",
    "gateway.serviceName=kore-gateway-istio",
  ]);
  const withoutServiceName = render(["--set-string", "zone=corekraft.ca"]);
  assert.equal(withServiceName, withoutServiceName);
  assert.ok(
    withServiceName.includes(rewriteTo("corekraft.ca", "kore-gateway")),
    withServiceName,
  );
});

test("with the flag on and serviceName empty, the render falls back to the Gateway name, as today", () => {
  const out = render([
    "--set",
    fixedService,
    "--set-string",
    "zone=corekraft.ca",
  ]);
  assert.ok(out.includes(rewriteTo("corekraft.ca", "kore-gateway")), out);
});

test("the nonprod values file names the Gateway Service when the run-time zone and the flag are set", () => {
  const out = render([
    "-f",
    nonprodValues,
    "--set",
    fixedService,
    "--set-string",
    "zone=nonprod.corekraft.ca",
  ]);
  assert.ok(
    out.includes(rewriteTo("nonprod.corekraft.ca", "kore-gateway-istio")),
    out,
  );
});

test("the prod values file names the Gateway Service when the run-time zone and the flag are set", () => {
  const out = render([
    "-f",
    prodValues,
    "--set",
    fixedService,
    "--set-string",
    "zone=corekraft.ca",
  ]);
  assert.ok(out.includes(rewriteTo("corekraft.ca", "kore-gateway-istio")), out);
});

test("a render with no zone is refused, naming the zone it lacks", () => {
  assert.throws(() => render([]), /at '\/zone': minLength: got 0, want 3/);
});
