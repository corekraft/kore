import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot, loadRepository } from "../../src/config/index.js";
import { component } from "./agent-runtime-component-support.js";

interface Manifest {
  kind: string;
  metadata: { name: string; namespace?: string };
  data?: Record<string, string>;
}

const run = promisify(execFile);
const image = `ghcr.io/corekraft/agent-runtime/agent-sandbox@sha256:${"a".repeat(64)}`;

async function setupChart(...set: string[]): Promise<Manifest[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "platform-substrate",
    join(root, "infra/charts/platform-substrate"),
    "--namespace",
    "ate-system",
    "--values",
    join(root, "infra/environments/nonprod/values/agent-substrate.yaml"),
    ...set.flatMap((value) => ["--set", value]),
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

function configMaps(found: Manifest[], name: string): Manifest[] {
  return found.filter(
    ({ kind, metadata }) => kind === "ConfigMap" && metadata.name === name,
  );
}

const serviceOn = [
  "features.agent-runtime-service=true",
  `sandbox.image=${image}`,
];

test("the copy for the service holds the actor template of the setup, byte for byte, and nothing else", async () => {
  const found = await setupChart(...serviceOn);
  const [setup] = configMaps(found, "substrate-setup");
  const [copy] = configMaps(found, "agent-runtime-actor-template");

  expect(copy!.data).toEqual({
    "actor-template.json": setup!.data!["actor-template.json"],
  });
});

test("the copy is in the namespace where the service runs", async () => {
  const repository = await loadRepository("nonprod", await findRoot());

  const [copy] = configMaps(
    await setupChart(...serviceOn),
    "agent-runtime-actor-template",
  );

  expect(copy!.metadata.namespace).toBe(
    component(repository, "kore-agent-runtime").namespace,
  );
});

test("with the flag of the service off, the setup chart makes no copy", async () => {
  const found = await setupChart(`sandbox.image=${image}`);

  expect(configMaps(found, "agent-runtime-actor-template")).toEqual([]);
});

test("with the flag of the service on and no sandbox image, the install fails and says what to set", async () => {
  await expect(
    setupChart("features.agent-runtime-service=true", "sandbox.image="),
  ).rejects.toThrow(
    /there is no actor template for the service\. Set sandbox\.image to the sandbox image with its digest, or turn agent-runtime-service off\./,
  );
});
