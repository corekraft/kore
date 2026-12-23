import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { loadRepository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

const run = promisify(execFile);
const name = "kore-agent-substrate";
const service = "agent-runtime--nonprod";
const withoutSuffix = [
  '"kubernetes.io/metadata.name":"agent-runtime"',
  "ns/agent-runtime/",
  "serviceaccount:agent-runtime:",
];

interface Policy {
  kind: string;
  metadata: { name: string; namespace: string };
  spec: { ingress: { from: { namespaceSelector?: unknown }[] }[] };
}

async function substrate(
  environment: string,
  ...extra: string[]
): Promise<Policy[]> {
  const repository = await loadRepository(environment);
  const component = repository.catalog.components.find((c) => c.name === name);
  if (!component) {
    throw new Error(
      `No component named ${name}. Add it to infra/catalog/components.yaml.`,
    );
  }
  const { stdout } = await run(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      [...helmTemplateArgs(repository, component), ...extra],
    ),
    { cwd: repository.root, maxBuffer: 32 * 1024 * 1024 },
  );
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Policy | null)
    .filter((manifest): manifest is Policy => manifest !== null);
}

test("on nonprod the Substrate API and the router admit the service in its own namespace", async () => {
  const manifests = await substrate("nonprod");
  for (const server of ["ate-api-server", "atenet-router"]) {
    const policy = manifests.find(
      (manifest) =>
        manifest.kind === "NetworkPolicy" &&
        manifest.metadata.namespace === "ate-system" &&
        manifest.metadata.name === server,
    );
    expect(JSON.stringify(policy?.spec.ingress[0]?.from), server).toContain(
      `"kubernetes.io/metadata.name":"${service}"`,
    );
  }
});

test("on nonprod no rendered object names the service in a namespace with no environment suffix", async () => {
  const render = JSON.stringify(await substrate("nonprod"));
  expect(withoutSuffix.filter((text) => render.includes(text))).toEqual([]);
});

test("another environment keeps the default namespace of the chart", async () => {
  const setup = `setup.image=ghcr.io/corekraft/agent-runtime/service@sha256:${"a".repeat(64)}`;
  const render = JSON.stringify(
    await substrate("local", "--set-string", setup),
  );
  expect(render).not.toContain(service);
});

test("nonprod names the namespace of the service component as the caller of agent substrate", async () => {
  const repository = await loadRepository("nonprod");
  const digest = `@sha256:${"a".repeat(64)}`;
  const caller = (
    await substrate(
      "nonprod",
      "--set-string",
      `setup.image=ghcr.io/corekraft/agent-runtime/service${digest}`,
      "--set-string",
      `sandbox.image=ghcr.io/corekraft/agent-runtime/agent-sandbox${digest}`,
    )
  )
    .filter(({ kind }) => kind === "NetworkPolicy")
    .find(({ metadata }) => metadata.name === "atenet-router")!;

  const component = repository.catalog.components.find(
    ({ name }) => name === "kore-agent-runtime",
  );

  expect(
    component,
    "No component named kore-agent-runtime. Add it to infra/catalog/components.yaml first.",
  ).toBeDefined();
  expect(caller.spec.ingress[0]!.from[0]!.namespaceSelector).toEqual({
    matchLabels: { "kubernetes.io/metadata.name": component!.namespace },
  });
});

