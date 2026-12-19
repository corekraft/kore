import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);

async function render(set: string[] = []): Promise<string> {
  const root = await findRoot();
  const repository = await loadRepository("local");
  const { stdout } = await run("helm", [
    "template",
    "kore-platform-keycloak",
    join(root, "infra/charts/platform-keycloak"),
    "--namespace",
    "keycloak",
    ...platformHelmArgs(repository.environment, "kore-platform-keycloak"),
    ...set,
  ]);
  return stdout;
}

const clientDocuments = (rendered: string): string[] =>
  rendered.split(/^---$/m).filter((part) => /^kind: Client$/m.test(part));

test("the default render holds no agent client, so with agentClients off nothing reaches a cluster", async () => {
  assert.deepEqual(clientDocuments(await render()), []);
});

test("the schema refuses an unknown key under agentClients, so a misspelled key fails the render", async () => {
  await assert.rejects(
    render([
      "--set-json",
      'agentClients={"enabled":false,"clients":[],"unknown":true}',
    ]),
    /at '\/agentClients': additional properties 'unknown' not allowed/,
  );
});
