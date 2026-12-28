import assert from "node:assert/strict";
import { test } from "vitest";
import {
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import { renderChart, yamlDocuments } from "../../src/testing/index.js";

const digest =
  "sha256:ba4b133eb9586630024e71a617e66f37f29cc3534cdd46a6233e098ceded8dc9";

type RenderedDocument = {
  kind?: string;
  roleRef?: { name?: string };
  subjects?: { kind: string; name: string; namespace: string }[];
} | null;

function kinds(rendered: string): string[] {
  return rendered
    .split(/^---$/m)
    .filter((document) => !document.includes('"helm.sh/hook": test'))
    .flatMap((document) => {
      const kind = /^kind: (\w+)$/m.exec(document)?.[1];
      return kind === undefined ? [] : [kind];
    });
}

function withOpenbao(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, openbao: on },
    },
  };
}

test.runIf(process.env["KORE_CHECK_UPSTREAM_CHARTS"] === "1")(
  "the pinned OpenBao chart renders one replica with Raft storage, the static seal file, one audit device and no injector, CSI, Secret or ClusterRoleBinding",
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
    assert.equal(
      found.includes("ClusterRoleBinding"),
      false,
      "with the openbao flag off, no ClusterRoleBinding renders",
    );
    assert.match(rendered, /^ {2}replicas: 1$/m);
    assert.match(rendered, /storage "raft" \{/);
    assert.match(
      rendered,
      /current_key = "file:\/\/\/openbao\/seal\/static-seal\.key"/,
    );
    assert.equal(rendered.match(/^ {4}initialize "/gm), null);
    assert.match(rendered, /^ {4}audit "file" "file" \{/m);
    assert.match(rendered, /file_path = "\/openbao\/audit\/audit\.log"/);
    assert.ok(
      rendered.includes(
        `ghcr.io/corekraft/kore/mirror/openbao:2.7.3@${digest}`,
      ),
    );
  },
  120_000,
);

test.runIf(process.env["KORE_CHECK_UPSTREAM_CHARTS"] === "1")(
  "with the openbao flag on, the pinned OpenBao chart renders exactly one ClusterRoleBinding, to system:auth-delegator for the OpenBao server account",
  async () => {
    const repository = withOpenbao(await loadRepository("vps"), true);
    const component = repository.catalog.components.find(
      ({ name }) => name === "openbao",
    )!;
    const rendered = await renderChart(repository, component);
    const documents = (await yamlDocuments(rendered)) as RenderedDocument[];
    const bindings = documents.filter(
      (document) => document?.["kind"] === "ClusterRoleBinding",
    );
    assert.equal(
      bindings.length,
      1,
      "exactly one ClusterRoleBinding must render with the OpenBao chart",
    );
    assert.equal(bindings[0]?.["roleRef"]?.name, "system:auth-delegator");
    assert.deepEqual(bindings[0]?.["subjects"], [
      { kind: "ServiceAccount", name: "openbao", namespace: "openbao" },
    ]);
  },
  120_000,
);
