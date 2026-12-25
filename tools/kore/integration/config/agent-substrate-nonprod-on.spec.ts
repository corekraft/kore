import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { enabledComponents, loadRepository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

const run = promisify(execFile);

interface Manifest {
  kind: string;
  metadata: { name: string };
  data?: Record<string, string>;
  spec?: { template?: { spec: { containers: { args?: string[] }[] } } };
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
  expect(manifests.length, "nothing of Agent Substrate rendered").toBeGreaterThan(
    0,
  );
  return { text, manifests };
}

test("kore-nonprod renders Agent Substrate with no setup Job", async () => {
  const { manifests } = await substrateOfNonprod();
  const jobs = manifests
    .filter(({ kind }) => kind === "Job")
    .map(({ metadata }) => metadata.name);

  expect(jobs.filter((name) => name.startsWith("substrate-setup"))).toEqual([]);
});

test("kore-nonprod renders Agent Substrate with no actor template", async () => {
  const { manifests } = await substrateOfNonprod();
  const keys = manifests.flatMap(({ data }) => Object.keys(data ?? {}));

  expect(keys).not.toContain("actor-template.json");
});

test("kore-nonprod renders Agent Substrate with no image of agent-runtime", async () => {
  const { text } = await substrateOfNonprod();

  expect(text.match(/\S*(agent-runtime\/|agent-runtime-s)\S*@sha256:\S*/g)).toBe(
    null,
  );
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
  const args = manifests
    .filter(
      ({ kind, metadata }) =>
        kind === "Deployment" && metadata.name === "ate-api-server",
    )
    .flatMap(({ spec }) => spec!.template!.spec.containers)
    .flatMap((container) => container.args ?? []);

  expect(
    args.filter((arg) => arg.startsWith("--egress-gateway-spiffe-id")),
  ).toEqual(["--egress-gateway-spiffe-id="]);
});
