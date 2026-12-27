import assert from "node:assert/strict";
import { test } from "vitest";
import {
  featureEnabled,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import { renderChart, yamlDocuments } from "../../src/testing/index.js";

const flag = "openbao";
const digest =
  "sha256:ba4b133eb9586630024e71a617e66f37f29cc3534cdd46a6233e098ceded8dc9";

type Json = Record<string, any>;

function kinds(rendered: string): string[] {
  return rendered
    .split(/^---$/m)
    .filter((document) => !document.includes('"helm.sh/hook": test'))
    .flatMap((document) => {
      const kind = /^kind: (\w+)$/m.exec(document)?.[1];
      return kind === undefined ? [] : [kind];
    });
}

test.runIf(process.env["KORE_CHECK_UPSTREAM_CHARTS"] === "1")(
  "the pinned OpenBao chart renders one replica with Raft storage, the static seal file, one audit device and no injector, CSI or Secret",
  async () => {
    const repository = await loadRepository("vps");
    const component = repository.catalog.components.find(
      ({ name }) => name === "openbao",
    )!;
    const rendered = await renderChart(repository, component);
    const found = kinds(rendered);
    assert.equal(found.filter((kind) => kind === "StatefulSet").length, 1);
    assert.equal(found.includes("Deployment"), false, "no injector");
    assert.equal(found.includes("DaemonSet"), false, "no CSI provider");
    assert.equal(found.includes("Secret"), false, "no Kubernetes Secret");
    assert.equal(found.includes("MutatingWebhookConfiguration"), false);
    assert.equal(found.includes("ClusterRoleBinding"), false);
    assert.match(rendered, /^ {2}replicas: 1$/m);
    assert.match(rendered, /storage "raft" \{/);
    assert.match(
      rendered,
      /current_key = "file:\/\/\/openbao\/seal\/static-seal\.key"/,
    );
    assert.equal(rendered.match(/^ {4}initialize "/gm)?.length, 1);
    assert.match(rendered, /path = "sys\/audit\/file"/);
    assert.ok(
      rendered.includes(
        `ghcr.io/corekraft/kore/mirror/openbao:2.7.3@${digest}`,
      ),
    );
  },
  120_000,
);

test.runIf(process.env["KORE_CHECK_UPSTREAM_CHARTS"] === "1")(
  "with openbao on, the vps render holds exactly one ClusterRoleBinding to system:auth-delegator, bound to the OpenBao server ServiceAccount",
  async () => {
    const base = await loadRepository("vps");
    const repository: Repository = {
      ...base,
      environment: {
        ...base.environment,
        features: { ...base.environment.features, [flag]: true },
      },
    };
    assert.equal(featureEnabled(repository.environment, flag), true);
    const component = repository.catalog.components.find(
      (c) => c.name === flag,
    );
    assert.ok(component, "openbao is a catalog component");
    const documents = (await yamlDocuments(
      await renderChart(repository, component),
    )) as Json[];
    const bindings = documents.filter(
      (document) =>
        document?.["kind"] === "ClusterRoleBinding" &&
        document["roleRef"]?.name === "system:auth-delegator",
    );
    assert.equal(
      bindings.length,
      1,
      "exactly one ClusterRoleBinding to system:auth-delegator must render with openbao on",
    );
    assert.deepEqual(bindings[0]?.["subjects"], [
      { kind: "ServiceAccount", name: "openbao", namespace: "openbao" },
    ]);
  },
  120_000,
);
