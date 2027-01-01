import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const stack = "infra/tofu/stacks/openbao-vault";
const secretPath = "secret/data/kore-signin-test/signin-test-password";
const secretMetadata = "secret/metadata/kore-signin-test/signin-test-password";
const tokenRules = [
  { path: "auth/token/lookup-self", capabilities: ["read"] },
  { path: "auth/token/revoke-self", capabilities: ["update"] },
];

type Rule = { path: string; capabilities: string[] };

async function read(path: string): Promise<string> {
  return readFile(`${repositoryRoot}${path}`, "utf8");
}

function rulesOf(policy: string): Rule[] {
  return [
    ...policy.matchAll(/path "([^"]+)" \{\s*capabilities = \[([^\]]*)\]\s*\}/g),
  ].map((match) => ({
    path: match[1] ?? "",
    capabilities: [...(match[2] ?? "").matchAll(/"([^"]+)"/g)].map(
      (item) => item[1] ?? "",
    ),
  }));
}

function policyTextWithoutComments(policy: string): string {
  return policy
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n")
    .trim();
}

const tokenPolicyText = [
  'path "auth/token/lookup-self" {',
  '  capabilities = ["read"]',
  "}",
  "",
  'path "auth/token/revoke-self" {',
  '  capabilities = ["update"]',
  "}",
].join("\n");

function resourceBlock(source: string, header: string): string {
  const start = source.indexOf(header);
  if (start === -1) {
    assert.fail(`${header} is missing from the stack`);
  }
  return source.slice(start, source.indexOf("\n}\n", start));
}

test("the sign-in test job policy is exactly the password read and write, the metadata delete and the token self rights", async () => {
  assert.equal(
    policyTextWithoutComments(
      await read(`${stack}/signin-test-job-policy.hcl`),
    ),
    [
      `path "${secretPath}" {`,
      '  capabilities = ["create", "update", "read"]',
      "}",
      "",
      `path "${secretMetadata}" {`,
      '  capabilities = ["delete"]',
      "}",
      "",
      tokenPolicyText,
    ].join("\n"),
  );
});

test("the sign-in test sweeper policy is exactly the metadata delete and the token self rights", async () => {
  assert.equal(
    policyTextWithoutComments(
      await read(`${stack}/signin-test-sweeper-policy.hcl`),
    ),
    [
      `path "${secretMetadata}" {`,
      '  capabilities = ["delete"]',
      "}",
      "",
      tokenPolicyText,
    ].join("\n"),
  );
});

test("the sign-in test roles bind one ServiceAccount each, in the kore-signin-test namespace, with the openbao audience and no default policy", async () => {
  const main = await read(`${stack}/main.tf`);
  for (const [role, account, policy] of [
    ["kore-signin-test-job", "signin-test-job", "signin_test_job"],
    ["kore-signin-test-sweeper", "signin-test-sweeper", "signin_test_sweeper"],
  ]) {
    const block = resourceBlock(
      main,
      `resource "vault_kubernetes_auth_backend_role" "${policy}"`,
    );
    assert.match(block, new RegExp(`role_name\\s*=\\s*"${role}"`));
    assert.match(
      block,
      new RegExp(`bound_service_account_names\\s*=\\s*\\["${account}"\\]`),
    );
    assert.match(
      block,
      /bound_service_account_namespaces\s*=\s*\["kore-signin-test"\]/,
    );
    assert.match(block, /audience\s*=\s*"openbao"/);
    assert.match(block, /token_no_default_policy\s*=\s*true/);
    assert.match(block, /token_ttl\s*=\s*60/);
  }
});

test("each sign-in test role takes its own policy only, and its token lives 60 seconds at most", async () => {
  const main = await read(`${stack}/main.tf`);
  for (const policy of ["signin_test_job", "signin_test_sweeper"]) {
    const block = resourceBlock(
      main,
      `resource "vault_kubernetes_auth_backend_role" "${policy}"`,
    );
    assert.match(
      block,
      new RegExp(
        `token_policies\\s*=\\s*\\[vault_policy\\.${policy}\\.name\\]`,
      ),
    );
    assert.match(block, /^\s*token_max_ttl\s*=\s*60\s*$/m);
  }
});

test("the kore-suborgs policy adds the token self rights that External Secrets calls", async () => {
  const template = await read(`${stack}/kore-suborgs-policy.hcl.tftpl`);
  assert.deepEqual(rulesOf(template).slice(1), tokenRules);
});
