import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository, orderedComponents } from "../config/index.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

test("release graph order is stable", async () => {
  const repository = await loadRepository("local");
  const first = orderedComponents(repository.catalog).map(({ name }) => name);
  const second = orderedComponents(repository.catalog).map(({ name }) => name);
  assert.deepEqual(first, second);
  assert.ok(
    first.indexOf("cert-manager") < first.indexOf("opentelemetry-operator"),
  );
  assert.ok(
    first.indexOf("crossplane") < first.indexOf("kore-platform-config"),
  );
  assert.ok(
    first.indexOf("opentelemetry-operator") <
      first.indexOf("kore-platform-config"),
  );
});

test("storage primitives are installed before observability claims PVCs", async () => {
  const repository = await loadRepository("local");
  const order = orderedComponents(repository.catalog).map(({ name }) => name);

  assert.ok(order.indexOf("kore-storage") >= 0);
  assert.ok(order.indexOf("kore-storage") < order.indexOf("loki"));
  assert.ok(
    order.indexOf("kore-storage") < order.indexOf("kore-platform-config"),
  );
});

test("Crossplane database permissions are installed before the PostgreSQL API", async () => {
  const repository = await loadRepository("local");
  const order = orderedComponents(repository.catalog).map(({ name }) => name);

  assert.ok(order.indexOf("kore-postgresql-rbac") >= 0);
  assert.ok(
    order.indexOf("kore-postgresql-rbac") <
      order.indexOf("kore-postgresql-api"),
  );
});

test("kore-platform-backstage installs after kore-platform-config and kore-platform-dns, which add the shared gateway listener and the Keycloak host record its OIDC discovery needs", async () => {
  const repository = await loadRepository("local");
  const order = orderedComponents(repository.catalog).map(({ name }) => name);

  assert.ok(order.indexOf("kore-platform-config") >= 0);
  assert.ok(order.indexOf("kore-platform-dns") >= 0);
  assert.ok(
    order.indexOf("kore-platform-config") <
      order.indexOf("kore-platform-backstage"),
  );
  assert.ok(
    order.indexOf("kore-platform-dns") <
      order.indexOf("kore-platform-backstage"),
  );
});

test("Gateway chart does not create its TLS certificate in the same release", async () => {
  const repository = await loadRepository("local");
  const gateway = await readFile(
    join(
      repository.root,
      "infra/charts/platform-config/templates/gateway.yaml",
    ),
    "utf8",
  );

  assert.match(gateway, /kind: Gateway/);
  assert.doesNotMatch(gateway, /kind: Certificate/);
});

const allowedPorts =
  /ports:\s*\[{{ \.Values\.gateway\.port \| quote }}(?:{{ if include "platform-config\.databaseRoutes" \. }}, {{ \.Values\.gateway\.database\.port \| quote }}{{ end }})?\]/;

test("local Gateway uses a non-privileged HTTPS port so no process needs sudo", async () => {
  const repository = await loadRepository("local");
  const values = await readFile(
    join(
      repository.root,
      "infra/environments/local/values/platform-config.yaml",
    ),
    "utf8",
  );
  const gateway = await readFile(
    join(
      repository.root,
      "infra/charts/platform-config/templates/gateway.yaml",
    ),
    "utf8",
  );
  const policies = await readFile(
    join(
      repository.root,
      "infra/charts/platform-config/templates/mesh-policy.yaml",
    ),
    "utf8",
  );

  assert.match(values, /port:\s*8443/);
  assert.match(gateway, /port:\s*{{ \.Values\.gateway\.port }}/);
  assert.match(policies, allowedPorts);
});

test("platform authorization allows HTTPS only to the named Gateway", async () => {
  const repository = await loadRepository("local");
  const policies = await readFile(
    join(
      repository.root,
      "infra/charts/platform-config/templates/mesh-policy.yaml",
    ),
    "utf8",
  );

  assert.match(policies, /name: gateway-allow-https/);
  assert.match(
    policies,
    /gateway\.networking\.k8s\.io\/gateway-name: kore-gateway/,
  );
  assert.match(policies, /action: ALLOW/);
  assert.match(policies, allowedPorts);
});

test("reference API L7 authorization is attached to an enrolled ambient waypoint", async () => {
  const repository = await loadRepository("local");
  const workload = await readFile(
    join(
      repository.root,
      "apps/reference/charts/workload/templates/workloads.yaml",
    ),
    "utf8",
  );

  assert.match(workload, /gatewayClassName:\s*istio-waypoint/);
  assert.match(workload, /name:\s*reference-api-waypoint/);
  assert.match(workload, /istio\.io\/dataplane-mode:\s*ambient/);
  assert.match(workload, /istio\.io\/use-waypoint:\s*reference-api-waypoint/);
  assert.match(
    workload,
    /targetRefs:\s*\n\s+- group:\s*""\s*\n\s+kind:\s*Service\s*\n\s+name:\s*reference-api/,
  );
  assert.match(workload, /action:\s*CUSTOM/);
  assert.match(
    workload,
    /principals:\s*\["cluster\.local\/ns\/\{\{ \.Release\.Namespace \}\}\/sa\/reference-api-waypoint"\]/,
  );
});

test("the reference waypoint publishes the authenticated peer identity to OPA (ADR 0066)", async () => {
  const repository = await loadRepository("local");
  const workload = await readFile(
    join(
      repository.root,
      "apps/reference/charts/workload/templates/workloads.yaml",
    ),
    "utf8",
  );

  assert.match(
    workload,
    /infrastructure:\s*\n\s+annotations:\s*\{\s*ambient\.istio\.io\/xfcc-include-client-identity:\s*"true"\s*\}/,
  );
});

test("OpenTelemetry collector readiness targets the pinned chart deployment", async () => {
  const repository = await loadRepository("local");
  const collector = repository.catalog.components.find(
    ({ name }) => name === "otel-collector",
  )!;

  assert.deepEqual(collector.readiness, ["deployment/otel-collector"]);
});

test("local storage classes wait for the first consumer because the local-path provisioner cannot bind without a node", async () => {
  const repository = await loadRepository("local");
  const storage = await readFile(
    join(
      repository.root,
      "infra/charts/platform-storage/templates/storage.yaml",
    ),
    "utf8",
  );

  assert.equal(
    (storage.match(/volumeBindingMode: WaitForFirstConsumer/g) ?? []).length,
    2,
  );
  assert.doesNotMatch(storage, /volumeBindingMode: Immediate/);
});

test("local Loki configuration declares filesystem storage buckets", async () => {
  const repository = await loadRepository("local");
  const values = await readFile(
    join(repository.root, "infra/environments/local/values/loki.yaml"),
    "utf8",
  );

  assert.match(values, /type:\s*filesystem/);
  assert.match(values, /bucketNames:\s*\n\s+chunks:/);
  assert.match(values, /\n\s+ruler:/);
  assert.match(values, /chunksCache:\s*\n\s+enabled:\s*false/);
  assert.match(values, /resultsCache:\s*\n\s+enabled:\s*false/);
});

test("local Grafana does not require an unmaterialized admin Secret", async () => {
  const repository = await loadRepository("local");
  const values = await readFile(
    join(repository.root, "infra/environments/local/values/grafana.yaml"),
    "utf8",
  );

  assert.doesNotMatch(values, /existingSecret:/);
  assert.match(values, /anonymous:\s*\n\s+enabled:\s*true/);
});

test("local Grafana does not chown existing hostpath data on startup", async () => {
  const repository = await loadRepository("local");
  const values = await readFile(
    join(repository.root, "infra/environments/local/values/grafana.yaml"),
    "utf8",
  );

  assert.match(values, /initChownData:\s*\n\s+enabled:\s*false/);
});

test("Crossplane Functions are their own release, ordered after Crossplane and before the PostgreSQL API", async () => {
  const repository = await loadRepository("local");
  const order = orderedComponents(repository.catalog).map(({ name }) => name);
  const functions = repository.catalog.components.find(
    ({ name }) => name === "kore-crossplane-functions",
  );

  assert.ok(functions, "a kore-crossplane-functions release exists");
  assert.ok(order.indexOf("crossplane") < order.indexOf(functions.name));
  assert.ok(
    order.indexOf(functions.name) < order.indexOf("kore-postgresql-api"),
  );
  assert.deepEqual(functions.readiness, [
    "function.pkg.crossplane.io/function-go-templating",
    "function.pkg.crossplane.io/function-auto-ready",
  ]);
});

test("only the Crossplane Functions release declares Function packages", async () => {
  const repository = await loadRepository("local");
  const read = (path: string) => readFile(join(repository.root, path), "utf8");

  assert.doesNotMatch(
    await read("infra/apis/postgresql/compositions/local.yaml"),
    /kind: Function\b/,
  );
  const functions = await read(
    "infra/apis/crossplane-functions/functions.yaml",
  );
  assert.match(functions, /name: function-go-templating/);
  assert.match(functions, /name: function-auto-ready/);
});

test("vps istio-cni lists its overlay values file after the mirror file", async () => {
  const repository = await loadRepository("vps");
  assert.deepEqual(repository.environment.componentValues?.["istio-cni"], [
    "infra/environments/vps/values/mirror/istio-cni.yaml",
    "infra/environments/vps/values/istio-cni.yaml",
  ]);
});

test.each(["local", "vps"])(
  "%s istio-cni reads and writes the CNI directories k3s uses",
  async (name) => {
    const repository = await loadRepository(name);
    const files = repository.environment.componentValues?.["istio-cni"] ?? [];
    const values = Object.assign(
      {},
      ...(await Promise.all(
        files.map(async (path) =>
          JSON.parse(await readFile(join(repository.root, path), "utf8")),
        ),
      )),
    );
    assert.equal(values.cniConfDir, "/var/lib/rancher/k3s/agent/etc/cni/net.d");
    assert.equal(values.cniBinDir, "/var/lib/rancher/k3s/data/cni");
  },
);
