import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  initialised,
  nonprodName,
  resultOfFailure,
  runnerEnvironment,
  stackDirectory,
  tofu,
} from "./openbao-vault-stack-runner.js";
import { startFakeOpenBao } from "./openbao-vault-stack-support.js";

const read = (name: string) => readFile(join(stackDirectory, name), "utf8");
const template = await read("kore-suborgs-policy.hcl.tftpl");
const main = await read("main.tf");
const variables = await read("variables.tf");
const accessor = "auth_kubernetes_0a1b2c";
const caller = `{{identity.entity.aliases.${accessor}.metadata.service_account_namespace}}`;

type Rule = { path: string; capabilities: string[] };

function policyFor(namespace: string): Rule[] {
  const rendered = template
    .replaceAll("${accessor}", accessor)
    .replaceAll(caller, namespace);
  return [
    ...rendered.matchAll(
      /path "([^"]+)" \{\s*capabilities = \[([^\]]*)\]\s*\}/g,
    ),
  ].map((match) => ({
    path: match[1] ?? "",
    capabilities: [...(match[2] ?? "").matchAll(/"([^"]+)"/g)].map(
      (item) => item[1] ?? "",
    ),
  }));
}

function granted(rules: Rule[], path: string, capability: string): boolean {
  return rules.some(
    (rule) =>
      rule.capabilities.includes(capability) &&
      (rule.path.endsWith("*")
        ? path.startsWith(rule.path.slice(0, -1))
        : path === rule.path),
  );
}

test("a run drops each VAULT_ variable that the shell passes, so only the fake target's address reaches the provider", () => {
  const environment = runnerEnvironment({
    VAULT_AGENT_ADDR: "http://agent.example",
    VAULT_ADDR: "http://vault.example",
    HOME: "/home/runner",
  });
  assert.deepEqual(environment, { HOME: "/home/runner" });
});

test("the policy gives a caller one read path below its own namespace, and reads its own suborg's keys, plus its own token self rights", () => {
  assert.deepEqual(policyFor("alpha"), [
    { path: "kore-suborgs/data/alpha/*", capabilities: ["read"] },
    { path: "auth/token/lookup-self", capabilities: ["read"] },
    { path: "auth/token/revoke-self", capabilities: ["update"] },
  ]);
  assert.equal(
    granted(policyFor("alpha"), "kore-suborgs/data/alpha/billing/api-key", "read"),
    true,
  );
});

test("a caller never reads a key of another suborg, of the preview namespace of a suborg, or of a namespace that only starts with its name, and the preview namespace reads its own keys", () => {
  const key = "billing/api-key";
  assert.equal(
    granted(policyFor("alpha"), `kore-suborgs/data/beta/${key}`, "read"),
    false,
  );
  assert.equal(
    granted(policyFor("alpha--preview"), `kore-suborgs/data/beta/${key}`, "read"),
    false,
  );
  assert.equal(
    granted(policyFor("beta"), `kore-suborgs/data/alpha--preview/${key}`, "read"),
    false,
  );
  assert.equal(
    granted(policyFor("alpha"), `kore-suborgs/data/alpha-two/${key}`, "read"),
    false,
  );
  assert.equal(
    granted(
      policyFor("alpha--preview"),
      `kore-suborgs/data/alpha--preview/${key}`,
      "read",
    ),
    true,
  );
});

test("no caller reads a metadata path or writes a key", () => {
  const rules = policyFor("alpha");
  assert.equal(
    granted(rules, "kore-suborgs/data/alpha/billing/api-key", "read"),
    true,
  );
  assert.equal(
    granted(rules, "kore-suborgs/metadata/alpha/billing/api-key", "read"),
    false,
  );
  assert.equal(
    granted(rules, "kore-suborgs/data/alpha/billing/api-key", "update"),
    false,
  );
  assert.equal(
    granted(rules, "kore-suborgs/data/alpha/billing/api-key", "create"),
    false,
  );
});

test("a policy for namespace kore-workers grants nothing under secret/", () => {
  const rules = policyFor("kore-workers");
  assert.equal(
    rules.some((rule) => rule.path.startsWith("secret/")),
    false,
  );
  assert.equal(
    granted(rules, "secret/data/kore-workers/acme/grant-one", "read"),
    false,
  );
});

test("a caller in namespace alpha cannot read alpha-x/ or alpha--preview/, because its path ends at the slash", () => {
  assert.equal(
    granted(policyFor("alpha"), "kore-suborgs/data/alpha/billing/api-key", "read"),
    true,
  );
  assert.equal(
    granted(
      policyFor("alpha"),
      "kore-suborgs/data/alpha-x/billing/api-key",
      "read",
    ),
    false,
  );
  assert.equal(
    granted(
      policyFor("alpha"),
      "kore-suborgs/data/alpha--preview/billing/api-key",
      "read",
    ),
    false,
  );
});

test("the mount and the policy use one name, kore-suborgs", () => {
  const kvMount = "kore-suborgs";
  assert.match(main, /resource "vault_mount" "suborgs"[\s\S]*?path\s*=\s*"kore-suborgs"/);
  assert.equal(template.includes(`path "${kvMount}/data/`), true);
});

test("the kore-suborgs mount holds KV version 2, refuses destroy, and waits for the target gate", () => {
  assert.match(
    main,
    /resource "vault_mount" "suborgs"[\s\S]*?version\s*=\s*"2"[\s\S]*?prevent_destroy\s*=\s*true/,
  );
  assert.match(
    main,
    /resource "vault_mount" "suborgs"[\s\S]*?depends_on\s*=\s*\[ephemeral\.vault_generic_secret\.target\]/,
  );
});

test("the stack declares the KV version 2 mount, the Kubernetes auth method and a role that binds the reader in every namespace", () => {
  assert.match(
    main,
    /resource "vault_mount" "secret"[\s\S]*?path\s*=\s*"secret"[\s\S]*?version\s*=\s*"2"/,
  );
  assert.match(
    main,
    /resource "vault_auth_backend" "kubernetes"[\s\S]*?type\s*=\s*"kubernetes"/,
  );
  assert.match(main, /role_name\s*=\s*"kore-suborgs"/);
  assert.match(
    main,
    /bound_service_account_names\s*=\s*\[local\.reader_service_account\]/,
  );
  assert.match(main, /bound_service_account_namespaces\s*=\s*\["\*"\]/);
  assert.match(
    main,
    /token_policies\s*=\s*\[vault_policy\.kore_suborgs\.name\]/,
  );
  assert.match(main, /audience\s*=\s*"openbao"/);
  assert.match(main, /token_no_default_policy\s*=\s*true/);
  assert.match(main, /token_ttl\s*=\s*60/);
  assert.match(main, /token_max_ttl\s*=\s*60/);
});

test("the six always-there OpenBao objects and the signing mount and key refuse destroy", () => {
  assert.equal([...main.matchAll(/prevent_destroy\s*=\s*true/g)].length, 8);
  assert.match(
    main,
    /resource "vault_mount" "dump_signing" \{[^}]*lifecycle \{\s*prevent_destroy = true/,
  );
  assert.match(
    main,
    /resource "vault_transit_secret_backend_key" "dump_signing" \{[^}]*lifecycle \{\s*prevent_destroy = true/,
  );
});

test("the target gate reads the cluster name through an ephemeral resource, and the sixteen OpenBao objects wait for that read", () => {
  assert.match(main, /ephemeral "vault_generic_secret" "target"/);
  assert.doesNotMatch(main, /data "vault_generic_secret"/);
  assert.doesNotMatch(main, /terraform_data/);
  assert.equal(
    [
      ...main.matchAll(
        /depends_on\s*=\s*\[ephemeral\.vault_generic_secret\.target\]/g,
      ),
    ].length,
    16,
  );
});

test("the page of steps checks the CA against the cluster's own certificate before any apply", async () => {
  const readme = await read("README.md");
  const step = readme.split("\n").find((line) => line.includes("kubernetes_ca_cert"));
  assert.ok(step, "the page of steps must name kubernetes_ca_cert");
  assert.match(step, /kube-root-ca\.crt/);
  assert.match(step, /before any apply/);
});

test("the target address and the CA have no default, so a run names its target", () => {
  for (const name of ["vault_address", "kubernetes_ca_cert"]) {
    const block =
      new RegExp(`variable "${name}" \\{([\\s\\S]*?)\\n\\}`).exec(
        variables,
      )?.[1] ?? "";
    assert.doesNotMatch(block, /default\s*=/, `${name} must have no default`);
  }
});

test("the reader ServiceAccount, the auth mount and the API host are fixed in main.tf, and a run cannot set them", () => {
  assert.match(main, /reader_service_account\s*=\s*"kore-secret-reader"/);
  assert.match(main, /kubernetes_auth_mount\s*=\s*"kubernetes"/);
  assert.match(
    main,
    /kubernetes_host\s*=\s*"https:\/\/kubernetes\.default\.svc"/,
  );
  for (const name of [
    "service_account_name",
    "kubernetes_auth_mount",
    "kubernetes_host",
  ]) {
    assert.doesNotMatch(
      variables,
      new RegExp(`variable "${name}"`),
      `${name} must not be a variable, so no -var or TF_VAR_ can set it`,
    );
  }
});

test("a failure with an exit code is a plan result, and a failure without one is thrown again", () => {
  assert.deepEqual(
    resultOfFailure(
      Object.assign(new Error("exit 1"), {
        code: 1,
        stdout: "plan out",
        stderr: " and err",
      }),
    ),
    { code: 1, out: "plan out and err" },
  );
  const missing = Object.assign(new Error("spawn tofu ENOENT"), {
    code: "ENOENT",
  });
  assert.throws(() => resultOfFailure(missing), /spawn tofu ENOENT/);
  const timedOut = Object.assign(new Error("timed out"), {
    code: null,
    killed: true,
  });
  assert.throws(() => resultOfFailure(timedOut), /timed out/);
});

test("the stack holds no token, reviewer JWT or password", () => {
  assert.doesNotMatch(
    `${main}\n${variables}\n${template}`,
    /token_reviewer_jwt|secret_id|password|\btoken\s*=/,
  );
});

test("the offline tests apply to a target that reports kore-local, refuse a target that reports another name, no name or no data, and pass the policy and role runs", async () => {
  const servers = [
    await startFakeOpenBao(18630, nonprodName),
    await startFakeOpenBao(18631, "prod-openbao"),
    await startFakeOpenBao(18632, nonprodName),
    await startFakeOpenBao(18633, nonprodName),
    await startFakeOpenBao(18635, "kore-local"),
  ];
  const [, , noName, noData] = servers;
  if (noName) {
    noName.state.sanitized = {};
  }
  if (noData) {
    noData.state.sanitized = null;
  }
  try {
    const { directory, targetAddress } = await initialised(18630, nonprodName);
    const testRun = await tofu(directory, targetAddress, ["test"]);
    assert.equal(testRun.code, 0, testRun.out);
  } finally {
    for (const server of servers) {
      server.close();
    }
  }
}, 300_000);
