import { execFile } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";
import { scripts } from "./agent-substrate-setup-support.js";

const run = promisify(execFile);
const image = `ghcr.io/corekraft/agent-runtime/agent-sandbox@sha256:${"a".repeat(64)}`;

interface Manifest {
  kind: string;
  metadata: { name: string };
  data?: Record<string, string>;
}

async function filesOfGit(...set: string[]): Promise<Record<string, string>> {
  const chart = join(await findRoot(), "infra/charts/platform-substrate");
  const { stdout } = await run("helm", [
    "template",
    "platform-substrate",
    chart,
    "--namespace",
    "ate-system",
    ...["caller.namespace=agent-runtime--nonprod", ...set].flatMap((value) => [
      "--set",
      value,
    ]),
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .find(
      (manifest) =>
        manifest?.kind === "ConfigMap" &&
        manifest.metadata.name === "substrate-setup",
    )!.data!;
}

async function read(files: Record<string, string>) {
  const { gitFiles } = await import(
    pathToFileURL(join(await findRoot(), scripts, "setup.mjs")).href
  );
  return gitFiles(async (name: string) => {
    if (name in files) {
      return files[name];
    }
    throw Object.assign(new Error(`ENOENT: ${name}`), { code: "ENOENT" });
  });
}

test("reads the access policy and the actor template under the names that git renders them", async () => {
  const wanted = await read(await filesOfGit(`sandbox.image=${image}`));

  expect(wanted.policy.bindings).toHaveLength(2);
  expect(wanted.template.metadata.name).toMatch(/^sandbox-[0-9a-f]{12}$/);
});

test("reads no actor template while git names no sandbox image", async () => {
  const wanted = await read(await filesOfGit());

  expect(wanted.policy.bindings).toHaveLength(2);
  expect(wanted.template).toBeUndefined();
});

test("refuses to run without the access policy of git, and names the file and the command", async () => {
  await expect(read({})).rejects.toThrow(
    "The file /setup/access-policy.json is not there, so the setup has no access policy of git. Git renders it in the ConfigMap substrate-setup of infra/charts/platform-substrate. Run `kore platform up --environment <environment>` again, with agent-runtime.sandbox-api off.",
  );
});
