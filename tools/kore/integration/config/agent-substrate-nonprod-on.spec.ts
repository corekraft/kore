import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { enabledComponents, loadRepository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

const run = promisify(execFile);
const mirror = "ghcr.io/corekraft/kore/mirror";
const sandboxImage = `${mirror}/agent-runtime-agent-sandbox@sha256:15e77756a14466f0469356fd7e41ce44b6cad3dbba27ce8d80ee6d03713220cd`;

interface Container {
  image: string;
  args?: string[];
}

interface Manifest {
  kind: string;
  metadata: { name: string };
  data?: Record<string, string>;
  spec?: {
    template?: {
      spec: {
        containers: Container[];
        initContainers?: Container[];
        volumes?: { secret?: { items?: { key: string }[] } }[];
      };
    };
  };
}

async function substrateOfNonprod() {
  const repository = await loadRepository("nonprod");
  const parts = enabledComponents(repository).filter(({ name }) =>
    name.startsWith("kore-agent-substrate"),
  );
  const rendered = await Promise.all(
    parts.map(async (part) => {
      const args = withAbsoluteChart(
        repository,
        part,
        helmTemplateArgs(repository, part),
      );
      const { stdout } = await run("helm", args, {
        cwd: repository.root,
        maxBuffer: 32 * 1024 * 1024,
      });
      return stdout;
    }),
  );
  const text = rendered.join("\n---\n");
  const manifests = parseAllDocuments(text)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest) => manifest !== null);
  expect(
    manifests.length,
    "nothing of Agent Substrate rendered",
  ).toBeGreaterThan(0);
  return { manifests };
}

function apiServerArgs(manifests: Manifest[]): string[] {
  return manifests
    .filter(
      ({ kind, metadata }) =>
        kind === "Deployment" && metadata.name === "ate-api-server",
    )
    .flatMap(({ spec }) => spec!.template!.spec.containers)
    .flatMap((container) => container.args ?? []);
}

test("kore-nonprod names only the bootstrap owner that names nobody", async () => {
  const { manifests } = await substrateOfNonprod();

  expect(
    apiServerArgs(manifests).filter((arg) =>
      arg.startsWith("--authz-bootstrap-owners"),
    ),
  ).toEqual(["--authz-bootstrap-owners=kore-no-bootstrap-owner"]);
});

test("kore-nonprod renders Agent Substrate with no setup Job", async () => {
  const { manifests } = await substrateOfNonprod();
  const jobs = manifests
    .filter(({ kind }) => kind === "Job")
    .map(({ metadata }) => metadata.name);

  expect(jobs.filter((name) => name.startsWith("substrate-setup"))).toEqual([]);
});

test("kore-nonprod renders the actor template with the mirrored sandbox image", async () => {
  const { manifests } = await substrateOfNonprod();
  const setup = manifests.find(
    ({ kind, metadata }) =>
      kind === "ConfigMap" && metadata.name === "substrate-setup",
  );
  const template = JSON.parse(setup?.data?.["actor-template.json"] ?? "{}") as {
    containers?: Container[];
  };

  expect(template.containers?.map((c) => c.image)).toEqual([sandboxImage]);
});

test("kore-nonprod closes the writes of Agent Substrate to the golden store", async () => {
  const { manifests } = await substrateOfNonprod();
  const keys = manifests
    .filter(
      ({ kind, metadata }) =>
        kind === "StatefulSet" && metadata.name === "ate-golden-store",
    )
    .flatMap(({ spec }) => spec!.template!.spec.volumes ?? [])
    .flatMap((volume) => volume.secret?.items ?? [])
    .map((item) => item.key)
    .filter((key) => key.startsWith("s3-"));

  expect(keys).toEqual(["s3-closed.json"]);
});

test("kore-nonprod waits for the worker of the pool agent-runtime", async () => {
  const repository = await loadRepository("nonprod");
  const substrate = enabledComponents(repository).find(
    ({ name }) => name === "kore-agent-substrate",
  );
  const { manifests } = await substrateOfNonprod();
  const pools = manifests
    .filter(({ kind }) => kind === "WorkerPool")
    .map(({ metadata }) => metadata.name);

  expect(pools).toEqual(["agent-runtime"]);
  expect(substrate!.readiness).toContain(
    "agent-sandbox-workers:deployment/agent-runtime",
  );
});

test("kore-nonprod gives ate-api-server an empty egress gateway identity", async () => {
  const { manifests } = await substrateOfNonprod();

  expect(
    apiServerArgs(manifests).filter((arg) =>
      arg.startsWith("--egress-gateway-spiffe-id"),
    ),
  ).toEqual(["--egress-gateway-spiffe-id="]);
});
