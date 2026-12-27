import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { parse } from "yaml";

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const stack = "infra/tofu/stacks/openbao-vault";
const policyHeader = 'resource "vault_policy" "openbao_snapshot"';
const roleHeader =
  'resource "vault_kubernetes_auth_backend_role" "openbao_snapshot"';
const targetGate =
  /depends_on\s*=\s*\[ephemeral\.vault_generic_secret\.target\]/;

type Rule = { path: string; capabilities: string[] };

async function read(path: string): Promise<string> {
  return readFile(`${repositoryRoot}${path}`, "utf8");
}

function topLevelBlock(source: string, header: string): string {
  const start = source.indexOf(header);
  assert.notEqual(start, -1, `${header} is missing from the stack`);
  return source.slice(start, source.indexOf("\n}\n", start));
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

test("the snapshot policy grants read on sys/storage/raft/snapshot and on no other path", async () => {
  const policy = await read(`${stack}/openbao-snapshot-policy.hcl`);
  assert.equal(
    policy.match(/path "/g)?.length,
    1,
    "the snapshot policy must hold one path block",
  );
  assert.deepEqual(rulesOf(policy), [
    { path: "sys/storage/raft/snapshot", capabilities: ["read"] },
  ]);
});

test("the snapshot policy grants no secret path, no write under sys and no token creation", async () => {
  const policy = await read(`${stack}/openbao-snapshot-policy.hcl`);
  assert.doesNotMatch(
    policy,
    /secret|kore-suborgs|auth\/token|\*/,
    "the snapshot policy must name no secret path, no token path and no wildcard",
  );
  for (const rule of rulesOf(policy)) {
    assert.deepEqual(
      rule.capabilities,
      ["read"],
      `${rule.path} must grant read and no other capability`,
    );
  }
});

test("the snapshot role binds only the ServiceAccount of the snapshot job, in its namespace, and the platform-config chart names the same two values", async () => {
  const chart = parse(
    await read("infra/charts/platform-config/values.yaml"),
  ) as {
    backupJobs: { namespace: string; openbaoSnapshotCronJob: string };
  };
  const main = await read(`${stack}/main.tf`);
  const binding = topLevelBlock(main, roleHeader);
  assert.match(
    binding,
    /bound_service_account_names\s*=\s*\[local\.snapshot_service_account\]/,
    "the snapshot role must bind only the snapshot job's ServiceAccount",
  );
  assert.match(
    binding,
    /bound_service_account_namespaces\s*=\s*\[local\.snapshot_namespace\]/,
    "the snapshot role must bind only the snapshot job's namespace",
  );
  assert.equal(
    /snapshot_namespace\s*=\s*"([^"]+)"/.exec(main)?.[1],
    chart.backupJobs.namespace,
    "the snapshot namespace must equal backupJobs.namespace in the platform-config values",
  );
  assert.equal(
    /snapshot_service_account\s*=\s*"([^"]+)"/.exec(main)?.[1],
    chart.backupJobs.openbaoSnapshotCronJob,
    "the snapshot ServiceAccount must equal backupJobs.openbaoSnapshotCronJob in the platform-config values",
  );
});

test("the snapshot policy and role exist only while the flag openbao-snapshots is on, and that variable defaults to false", async () => {
  const variables = await read(`${stack}/variables.tf`);
  const flag =
    /variable "openbao_snapshots" \{([\s\S]*?)\n\}/.exec(variables)?.[1] ?? "";
  assert.match(
    flag,
    /openbao-snapshots/,
    "the variable must stand for the flag openbao-snapshots",
  );
  assert.match(flag, /type\s*=\s*bool/);
  assert.match(
    flag,
    /default\s*=\s*false/,
    "openbao_snapshots must default to false",
  );
  const main = await read(`${stack}/main.tf`);
  for (const header of [policyHeader, roleHeader]) {
    assert.match(
      topLevelBlock(main, header),
      /count\s*=\s*var\.openbao_snapshots \? 1 : 0/,
      `${header} must exist only while openbao_snapshots is true`,
    );
  }
});

test("both snapshot objects wait for the target gate, so a refused target receives no snapshot write", async () => {
  const main = await read(`${stack}/main.tf`);
  for (const header of [policyHeader, roleHeader]) {
    assert.ok(
      targetGate.test(topLevelBlock(main, header)),
      `${header} must depend on the target gate`,
    );
  }
});

test("the policy and the role are both named kore-openbao-snapshot, the role sits on the kubernetes auth mount, and no token reviewer JWT is set", async () => {
  const main = await read(`${stack}/main.tf`);
  assert.match(
    topLevelBlock(main, policyHeader),
    /name\s*=\s*"kore-openbao-snapshot"/,
  );
  const role = topLevelBlock(main, roleHeader);
  assert.match(role, /role_name\s*=\s*"kore-openbao-snapshot"/);
  assert.match(role, /backend\s*=\s*vault_auth_backend\.kubernetes\.path/);
  assert.match(
    role,
    /token_policies\s*=\s*\[vault_policy\.openbao_snapshot\[0\]\.name\]/,
    "the role must issue tokens that carry the snapshot policy alone",
  );
  assert.doesNotMatch(
    main,
    /token_reviewer_jwt/,
    "the stack must set no token_reviewer_jwt",
  );
});

test("the role's tokens live 60 seconds, carry no default policy and accept the openbao audience", async () => {
  const main = await read(`${stack}/main.tf`);
  const role = topLevelBlock(main, roleHeader);
  assert.match(role, /token_ttl\s*=\s*60/);
  assert.match(role, /token_max_ttl\s*=\s*60/);
  assert.match(role, /token_no_default_policy\s*=\s*true/);
  assert.match(role, /audience\s*=\s*"openbao"/);
});
