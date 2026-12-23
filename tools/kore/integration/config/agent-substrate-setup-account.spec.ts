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
  metadata: { name: string };
  spec?: { template?: { spec: { containers: { args?: string[] }[] } } };
}

async function bootstrapOwnersOfNonprod(): Promise<string[]> {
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
    .filter((manifest) => manifest?.metadata.name === "ate-api-server")
    .flatMap((manifest) => manifest!.spec?.template?.spec.containers ?? [])
    .flatMap((container) => container.args ?? [])
    .filter((arg) => arg.startsWith(argument))
    .map((arg) => arg.slice(argument.length));
}

test("names no setup account in nonprod while the sandbox API is on there", async () => {
  const file = join(
    await findRoot(),
    "infra/environments/nonprod/flags/agent-runtime.json",
  );
  const { flags } = JSON.parse(await readFile(file, "utf8")) as {
    flags: Record<string, boolean>;
  };
  const owners = await bootstrapOwnersOfNonprod();

  expect(owners).not.toEqual([]);
  expect(flags["agent-runtime.sandbox-api"]).toEqual(expect.any(Boolean));
  expect(
    {
      listed: owners.includes(account),
      sandboxApi: flags["agent-runtime.sandbox-api"],
    },
    "Take the setup account out of apiServer.bootstrapOwners of nonprod, or turn agent-runtime.sandbox-api off: no marked sandbox starts while that account has a right.",
  ).not.toEqual({ listed: true, sandboxApi: true });
});
