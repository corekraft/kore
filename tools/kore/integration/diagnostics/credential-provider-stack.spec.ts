import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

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

function variableDefault(text: string, name: string): string | undefined {
  const block =
    new RegExp(`variable "${name}" \\{([\\s\\S]*?)\\n\\}`).exec(text)?.[1] ??
    "";
  return /default\s*=\s*"([^"]*)"/.exec(block)?.[1];
}

function resourceCount(text: string, type: string): number {
  return [...text.matchAll(new RegExp(`^resource "${type}" "`, "gm"))].length;
}

const policyTemplate =
  /^%\{ for suborg in suborgs ~\}\npath "secret\/data\/kore-workers\/\$\{suborg\}\/\+" \{\n  capabilities = \["read"\]\n\}\n%\{ endfor ~\}\n?$/;

test("renders one read-only path below kore-workers for each suborg", async () => {
  assert.match(await stackFile("policy.hcl.tftpl"), policyTemplate);
});

test("gives no path and no wildcard for the empty default suborg list", async () => {
  const template = await stackFile("policy.hcl.tftpl");
  assert.doesNotMatch(template, /\*/);
  assert.match(
    await stackFile("variables.tf"),
    /variable "suborgs" \{[\s\S]*?default\s*=\s*\[\]/,
  );
});

test("takes each suborg only as one DNS label, so a slash or a star cannot reach a path", async () => {
  assert.match(
    await stackFile("variables.tf"),
    /can\(regex\("\^\[a-z0-9\]\(\[a-z0-9-\]\{0,61\}\[a-z0-9\]\)\?\$", suborg\)\)/,
  );
});

test("renders the policy from the template and the suborg list", async () => {
  assert.match(
    await stackFile("main.tf"),
    /policy\s*=\s*templatefile\("\$\{path\.module\}\/policy\.hcl\.tftpl", \{ suborgs = var\.suborgs \}\)/,
  );
});

test("binds the credential-provider ServiceAccount in its namespace, through the openbao audience", async () => {
  const variables = await stackFile("variables.tf");
  assert.equal(variableDefault(variables, "service_account_name"), "credential-provider");
  assert.equal(
    variableDefault(variables, "service_account_namespace"),
    "kore-credential-provider",
  );
  const main = await stackFile("main.tf");
  assert.match(main, /bound_service_account_names\s*=\s*\[var\.service_account_name\]/);
  assert.match(main, /bound_service_account_namespaces\s*=\s*\[var\.service_account_namespace\]/);
  assert.match(main, /audience\s*=\s*"openbao"/);
});

test("gives the role's tokens 60 seconds, one use and no default policy", async () => {
  const main = await stackFile("main.tf");
  assert.match(main, /token_ttl\s*=\s*60\b/);
  assert.match(main, /token_max_ttl\s*=\s*60\b/);
  assert.match(main, /token_num_uses\s*=\s*1\b/);
  assert.match(main, /token_no_default_policy\s*=\s*true\b/);
});

test("declares one policy and one role, and no mount or auth method", async () => {
  const text = await configuration();
  assert.equal(resourceCount(text, "vault_policy"), 1);
  assert.equal(resourceCount(text, "vault_kubernetes_auth_backend_role"), 1);
  assert.equal(resourceCount(text, "vault_mount"), 0);
  assert.equal(resourceCount(text, "vault_auth_backend"), 0);
});

test("names the role, the policy and the auth mount as variables with the defaults the provider settings use", async () => {
  const variables = await stackFile("variables.tf");
  assert.equal(variableDefault(variables, "role_name"), "kore-credential-provider");
  assert.equal(variableDefault(variables, "policy_name"), "kore-credential-provider");
  assert.equal(variableDefault(variables, "kubernetes_auth_mount"), "kubernetes");
});
