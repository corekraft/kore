import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  componentValues,
  findRoot,
  loadRepository,
} from "../../src/config/index.js";

const run = promisify(execFile);
const account =
  "system:serviceaccount:agent-runtime-substrate-setup:substrate-setup";
const argument = "--authz-bootstrap-owners=";

interface Manifest {
  kind: string;
  metadata: { name: string };
  spec?: {
    template?: {
      spec: {
        containers: { args?: string[] }[];
        volumes?: { name: string; secret?: { items: { key: string }[] } }[];
      };
    };
  };
}

async function nonprodManifests(): Promise<Manifest[]> {
  const root = await findRoot();
  const repository = await loadRepository("nonprod");
  const component = repository.catalog.components.find(
    ({ name }) => name === "kore-agent-substrate",
  )!;
  const { stdout } = await run("helm", [
    "template",
    "platform-substrate",
    join(root, component.chart!),
    "--namespace",
    "ate-system",
    ...componentValues(repository, component).flatMap((file) => [
      "--values",
      join(root, file),
    ]),
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest) => manifest !== null);
}

async function sandboxApiOfNonprod(): Promise<boolean> {
  const file = join(
    await findRoot(),
    "infra/environments/nonprod/flags/agent-runtime.json",
  );
  const { flags } = JSON.parse(await readFile(file, "utf8")) as {
    flags: Record<string, boolean>;
  };
  const sandboxApi = flags["agent-runtime.sandbox-api"];
  expect(sandboxApi).toEqual(expect.any(Boolean));
  return sandboxApi!;
}

test("keeps the sandbox API off while nonprod names the setup account", async () => {
  const owners = (await nonprodManifests())
    .filter((manifest) => manifest.metadata.name === "ate-api-server")
    .flatMap((manifest) => manifest.spec?.template?.spec.containers ?? [])
    .flatMap((container) => container.args ?? [])
    .filter((arg) => arg.startsWith(argument))
    .map((arg) => arg.slice(argument.length));

  expect(owners).not.toEqual([]);
  expect(
    {
      listed: owners.includes(account),
      sandboxApi: await sandboxApiOfNonprod(),
    },
    "Take the setup account out of apiServer.bootstrapOwners of nonprod, or turn agent-runtime.sandbox-api off: no marked sandbox starts while that account has a right.",
  ).not.toEqual({ listed: true, sandboxApi: true });
});

test("keeps the sandbox API off while nonprod opens the writes of the golden store", async () => {
  const identities = (await nonprodManifests())
    .filter((manifest) => manifest.kind === "StatefulSet")
    .filter((manifest) => manifest.metadata.name === "ate-golden-store")
    .flatMap((manifest) => manifest.spec?.template?.spec.volumes ?? [])
    .flatMap((volume) => volume.secret?.items ?? [])
    .map((item) => item.key);

  expect(identities).toEqual([
    expect.stringMatching(/^s3-(open|closed)\.json$/),
  ]);
  expect(
    {
      writesOpen: identities.includes("s3-open.json"),
      sandboxApi: await sandboxApiOfNonprod(),
    },
    "Set store.substrateWrites of nonprod to false, or turn agent-runtime.sandbox-api off: no marked sandbox starts while a key can write a golden snapshot.",
  ).not.toEqual({ writesOpen: true, sandboxApi: true });
});
