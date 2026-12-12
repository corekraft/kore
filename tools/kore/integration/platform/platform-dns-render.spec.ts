import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const chart = `${root}infra/charts/platform-dns`;
const nonprodValues = `${root}infra/environments/nonprod/values/platform-dns.yaml`;
const prodValues = `${root}infra/environments/prod/values/platform-dns.yaml`;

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

test("the rewrite for zone corekraft.ca names the Gateway Service in serviceName", () => {
  const out = render([
    "--set-string",
    "zone=corekraft.ca",
    "--set-string",
    "gateway.serviceName=kore-gateway-istio",
  ]);
  assert.ok(out.includes(rewriteTo("corekraft.ca", "kore-gateway-istio")), out);
});

test("the rewrite for zone nonprod.corekraft.ca names the Gateway Service in serviceName", () => {
  const out = render([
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

test("with serviceName set, the custom DNS template makes no lookup call", async () => {
  const template = await readFile(`${chart}/templates/custom-dns.yaml`, "utf8");
  const [whenSet, whenEmpty] = template.split("{{- else }}");
  assert.ok(whenSet !== undefined && whenEmpty !== undefined, template);
  assert.doesNotMatch(whenSet, /lookup/);
  assert.match(whenEmpty, /lookup "v1" "Service"/);
});

test("with serviceName empty, the render matches today's, which falls back to the Gateway name", () => {
  const out = render(["--set-string", "zone=corekraft.ca"]);
  assert.ok(out.includes(rewriteTo("corekraft.ca", "kore-gateway")), out);
});

test("a zone in the nonprod values file and the same zone at run time give the same ConfigMap", () => {
  const fromFile = render(["-f", nonprodValues]);
  const fromRunTime = render([
    "--set-string",
    "zone=nonprod.corekraft.ca",
    "--set-string",
    "gateway.serviceName=kore-gateway-istio",
  ]);
  assert.equal(fromFile, fromRunTime);
});

test("the prod values file gives the zone corekraft.ca and the Gateway Service kore-gateway-istio", () => {
  const out = render(["-f", prodValues]);
  assert.ok(out.includes(rewriteTo("corekraft.ca", "kore-gateway-istio")), out);
});

test("a render with no zone is refused, naming the zone it lacks", () => {
  assert.throws(() => render([]), /at '\/zone': minLength: got 0, want 3/);
});
