import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const execFileAsync = promisify(execFile);
const root = await findRoot();
const stackDirectory = join(root, "infra/tofu/stacks/credential-provider");

async function stackFile(name: string): Promise<string> {
  return readFile(join(stackDirectory, name), "utf8");
}

async function configuration(): Promise<string> {
  const names = (await readdir(stackDirectory))
    .filter((name) => name.endsWith(".tf"))
    .sort();
  const texts = await Promise.all(names.map(stackFile));
  return texts.join("\n");
}

function variableBlock(text: string, name: string): string {
  return (
    new RegExp(`variable "${name}" \\{([\\s\\S]*?)\\n\\}`).exec(text)?.[1] ?? ""
  );
}

function resourceCount(text: string, type: string): number {
  return [...text.matchAll(new RegExp(`^resource "${type}" "`, "gm"))].length;
}

function isProcessFailure(
  error: unknown,
): error is Error & { stdout: string; stderr: string } {
  return (
    error instanceof Error &&
    "stdout" in error &&
    "stderr" in error &&
    typeof error.stdout === "string" &&
    typeof error.stderr === "string"
  );
}

async function tofu(args: readonly string[]): Promise<void> {
  try {
    await execFileAsync(
      "tofu",
      [`-chdir=${stackDirectory}`, ...args, "-no-color"],
      { timeout: 280_000, maxBuffer: 16 * 1024 * 1024 },
    );
  } catch (error) {
    if (!isProcessFailure(error)) {
      throw error;
    }
    throw new Error(
      `tofu ${args.join(" ")} failed in the credential-provider stack. Run the same command there to see the failing run.\n${error.stdout}${error.stderr}`,
    );
  }
}

test("passes its offline test, which renders the policy and the role under a mock provider", async () => {
  await tofu(["init", "-backend=false", "-input=false"]);
  await tofu(["test"]);
}, 300_000);

test("has no default suborg list, so a run without it refuses", async () => {
  assert.doesNotMatch(
    variableBlock(await stackFile("variables.tf"), "suborgs"),
    /default\s*=/,
  );
});

test("has no default target address, so a run cannot fall back to an address it did not name", async () => {
  assert.doesNotMatch(
    variableBlock(await stackFile("variables.tf"), "vault_address"),
    /default\s*=/,
  );
});

test("accepts one target name, committed in main.tf, and no variable can change it", async () => {
  assert.match(
    await stackFile("main.tf"),
    /kore_nonprod_cluster_name = "kore-nonprod"/,
  );
  assert.doesNotMatch(await stackFile("variables.tf"), /cluster_name/);
});

test("reads the cluster name through the vault provider's client, and no other HTTP client", async () => {
  const main = await stackFile("main.tf");
  assert.match(main, /data "vault_generic_secret" "target"/);
  assert.doesNotMatch(main, /data "http"/);
  assert.doesNotMatch(await stackFile("versions.tf"), /hashicorp\/http/);
});

test("the gate replaces on every plan, and the name read waits for the gate", async () => {
  const main = await stackFile("main.tf");
  assert.match(main, /resource "terraform_data" "apply_gate"/);
  assert.match(main, /depends_on\s*=\s*\[terraform_data\.apply_gate\]/);
  assert.match(main, /triggers_replace\s*=\s*uuid\(\)/);
});

test("the policy and the role wait for the name read, so no write precedes the check", async () => {
  const main = await stackFile("main.tf");
  for (const header of [
    'resource "vault_policy" "credential_provider"',
    'resource "vault_kubernetes_auth_backend_role" "credential_provider"',
  ]) {
    const block = main.slice(main.indexOf(header)).split(/\nresource /)[0] ?? "";
    assert.match(block, /depends_on\s*=\s*\[data\.vault_generic_secret\.target\]/, `${header} must wait for the name read`);
  }
});

test("the policy and the role refuse destroy, so a tofu destroy deletes neither", async () => {
  const main = await stackFile("main.tf");
  assert.equal(
    [...main.matchAll(/prevent_destroy\s*=\s*true/g)].length,
    2,
  );
  assert.match(main, /resource "vault_policy" "credential_provider"[\s\S]*?prevent_destroy\s*=\s*true/);
  assert.match(main, /resource "vault_kubernetes_auth_backend_role" "credential_provider"[\s\S]*?prevent_destroy\s*=\s*true/);
});

const koreNonprodClusterSetting = /cluster_name\s*[=:]\s*\\?"?kore-nonprod"?/;

test("recognises the cluster name setting in a YAML values file and in a server config", () => {
  assert.match(`cluster_name: kore-nonprod`, koreNonprodClusterSetting);
  assert.match(`cluster_name = "kore-nonprod"`, koreNonprodClusterSetting);
  assert.doesNotMatch(`cluster_name = "scratch-probe"`, koreNonprodClusterSetting);
  assert.match(String.raw`"config": "cluster_name = \"kore-nonprod\"\n"`, koreNonprodClusterSetting);
});

test("no prod, vps or common file names the cluster kore-nonprod, because only the nonprod server config may", async () => {
  for (const directory of [
    "infra/environments/common",
    "infra/environments/prod",
    "infra/environments/vps",
  ]) {
    for (const name of await readdir(join(root, directory), { recursive: true })) {
      const path = join(root, directory, name);
      if (!(await stat(path)).isFile()) {
        continue;
      }
      assert.doesNotMatch(
        await readFile(path, "utf8"),
        koreNonprodClusterSetting,
        `${directory}/${name} names the cluster kore-nonprod. Only the nonprod server config sets that name, and it must be merged before the first start of the nonprod OpenBao. Remove the setting from this file.`,
      );
    }
  }
});

test("declares one policy and one role, and no mount or auth method", async () => {
  const text = await configuration();
  assert.equal(resourceCount(text, "vault_policy"), 1);
  assert.equal(resourceCount(text, "vault_kubernetes_auth_backend_role"), 1);
  assert.equal(resourceCount(text, "vault_mount"), 0);
  assert.equal(resourceCount(text, "vault_auth_backend"), 0);
});

const fixedNames = [
  ["service_account_name", "credential-provider"],
  ["service_account_namespace", "kore-credential-provider"],
  ["policy_name", "kore-credential-provider"],
  ["role_name", "kore-credential-provider"],
  ["kubernetes_auth_mount", "kubernetes"],
] as const;

test("holds the ServiceAccount, its namespace, the policy, the role and the auth mount as fixed values in main.tf", async () => {
  const main = await stackFile("main.tf");
  for (const [name, value] of fixedNames) {
    assert.match(
      main,
      new RegExp(`${name}\\s*=\\s*"${value}"`),
      `${name} must be the fixed value "${value}" in main.tf`,
    );
  }
});

test("declares no variable for the ServiceAccount, its namespace, the policy, the role or the auth mount, so no run can change them", async () => {
  const variables = await stackFile("variables.tf");
  for (const [name] of fixedNames) {
    assert.doesNotMatch(
      variables,
      new RegExp(`variable "${name}" \\{`),
      `${name} is a fixed value in main.tf. Remove its variable block from variables.tf, and set the value in main.tf.`,
    );
  }
});
