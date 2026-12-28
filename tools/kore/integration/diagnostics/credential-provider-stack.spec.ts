import assert from "node:assert/strict";
import { mkdir, readdir, readFile, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  applyArguments,
  configuration,
  failingGit,
  git,
  resourceCount,
  root,
  type Refusal,
  runApply,
  stackFile,
  tofu,
  variableBlock,
  withApplyFixtures,
} from "./credential-provider-stack-support.js";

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

test("each stack declares expected_cluster_name with no default, admits only kore-local and kore-nonprod, and compares the reported cluster name with it", async () => {
  for (const stack of ["credential-provider", "openbao-vault", "secrets-api"]) {
    const variables = await readFile(join(root, "infra/tofu/stacks", stack, "variables.tf"), "utf8");
    const block = variableBlock(variables, "expected_cluster_name");
    assert.notEqual(block, "", `${stack} must declare the variable expected_cluster_name in variables.tf`);
    assert.doesNotMatch(block, /default\s*=/, `${stack}: expected_cluster_name must have no default, so a run names its cluster`);
    const admitted = /contains\((\[[^\]]*\]), var\.expected_cluster_name\)/.exec(block)?.[1];
    assert.ok(admitted, `${stack}: the validation of expected_cluster_name must call contains with a list and var.expected_cluster_name`);
    assert.deepEqual(JSON.parse(admitted), ["kore-local", "kore-nonprod"], `${stack}: the validation list of expected_cluster_name must be exactly ["kore-local", "kore-nonprod"]`);
    const main = await readFile(join(root, "infra/tofu/stacks", stack, "main.tf"), "utf8");
    assert.match(main, /try\(jsondecode\(self\.data_json\)\.cluster_name, ""\) == var\.expected_cluster_name/, `${stack}: main.tf must compare the reported cluster name with var.expected_cluster_name`);
  }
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

const koreClusterNameSetting = /cluster_name\s*[=:]\s*\\?"?(?:kore-nonprod|kore-local)"?/;

test("recognises the kore-nonprod and kore-local cluster name settings in a YAML values file and in a server config", () => {
  assert.match(`cluster_name: kore-nonprod`, koreClusterNameSetting);
  assert.match(`cluster_name = "kore-nonprod"`, koreClusterNameSetting);
  assert.doesNotMatch(`cluster_name = "scratch-probe"`, koreClusterNameSetting);
  assert.match(String.raw`"config": "cluster_name = \"kore-nonprod\"\n"`, koreClusterNameSetting);
  assert.match(`cluster_name: kore-local`, koreClusterNameSetting);
  assert.match(`cluster_name = "kore-local"`, koreClusterNameSetting);
});

test("no prod, vps or common file names the cluster kore-nonprod or kore-local, because only the nonprod server config may name kore-nonprod, and only the local server config may name kore-local", async () => {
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
        koreClusterNameSetting,
        `${directory}/${name} names the cluster kore-nonprod or kore-local. Only the nonprod server config may name kore-nonprod, and only the local server config may name kore-local. The nonprod server config must be merged before the first start of the nonprod OpenBao. Remove the setting from this file.`,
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

const operatorToken = "made-up-operator-token";

test("keeps the suborg list in git, in one named file that holds an explicit list", async () => {
  assert.match(await stackFile("kore-nonprod.tfvars"), /^suborgs\s*=\s*\[/m);
});

const refusals: Refusal[] = [
  {
    name: "refuses a run with no suborg list, and sends nothing to OpenBao",
    args: (openBao) => applyArguments(openBao, undefined),
    input: `${operatorToken}\n`,
    message: /suborg list/,
  },
  {
    name: "refuses a suborg list that git does not track, and sends nothing to OpenBao",
    arrange: async (stack) => writeFile(join(stack, "unlisted.tfvars"), 'suborgs = ["alpha-1"]\n'),
    args: (openBao) => applyArguments(openBao, "unlisted.tfvars"),
    input: `${operatorToken}\n`,
    message: /not in git/,
  },
  {
    name: "refuses an apply from a head that is not the head of main, and sends nothing to OpenBao",
    arrange: async (stack) => {
      await git(stack, ["switch", "--quiet", "-c", "made-up-branch"]);
      await writeFile(join(stack, "scratch-note.txt"), "made up\n");
      await git(stack, ["add", "scratch-note.txt"]);
      await git(stack, ["commit", "--quiet", "--message", "chore: made-up change off main"]);
    },
    args: (openBao) => applyArguments(openBao, "kore-nonprod.tfvars"),
    input: `${operatorToken}\n`,
    message: /head of main/,
  },
  {
    name: "refuses a suborg list in the stack folder that differs from the head of main, and sends nothing to OpenBao",
    arrange: async (stack) => writeFile(join(stack, "kore-nonprod.tfvars"), 'suborgs = ["alpha-1"]\n'),
    args: (openBao) => applyArguments(openBao, "kore-nonprod.tfvars"),
    input: `${operatorToken}\nyes\n`,
    message: /differs from the head of main/,
  },
  {
    name: "refuses a suborg list outside the stack folder even when it equals the head of main, and sends nothing to OpenBao",
    arrange: async (stack) => {
      const checkoutRoot = join(stack, "../../../..");
      await writeFile(join(checkoutRoot, "outside.tfvars"), 'suborgs = ["alpha-1"]\n');
      await git(checkoutRoot, ["add", "outside.tfvars"]);
      await git(checkoutRoot, ["commit", "--quiet", "--message", "chore: made-up list outside the stack"]);
      await git(checkoutRoot, ["push", "--quiet", "origin", "main"]);
    },
    args: (openBao) => applyArguments(openBao, "../../../../outside.tfvars"),
    input: `${operatorToken}\n`,
    message: /file name alone/,
  },
  {
    name: "refuses a symbolic link in the stack folder that points outside it, and sends nothing to OpenBao",
    arrange: async (stack) => {
      const target = join(stack, "../../../../outside-target.tfvars");
      await writeFile(target, 'suborgs = ["alpha-1"]\n');
      await symlink(target, join(stack, "linked.tfvars"));
    },
    args: (openBao) => applyArguments(openBao, "linked.tfvars"),
    input: `${operatorToken}\n`,
    message: /file name alone/,
  },
  {
    name: "refuses when git status cannot run, and says the check could not run",
    env: (stack) => failingGit(stack, "status"),
    args: (openBao) => applyArguments(openBao, "kore-nonprod.tfvars"),
    message: /could not run/,
    code: 2,
  },
  {
    name: "names a flag that has no value, for --suborgs",
    args: () => ["--suborgs"],
    message: /`--suborgs` needs a value/,
    code: 2,
  },
  {
    name: "names a flag that has no value, for --vault-address",
    args: () => ["--vault-address"],
    message: /`--vault-address` needs a value/,
    code: 2,
  },
];

test.each(refusals)("$name", async (refusal) => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    await refusal.arrange?.(stack);
    const env = refusal.env ? await refusal.env(stack) : {};
    const run = await runApply(stack, refusal.args(openBao), refusal.input ?? "", env);
    assert.notEqual(run.code, 0);
    if (refusal.code !== undefined) {
      assert.equal(run.code, refusal.code);
    }
    assert.match(run.output, refusal.message);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("ignores the operator token in the environment, and refuses an empty stdin", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    const run = await runApply(stack, applyArguments(openBao, "kore-nonprod.tfvars"), "");
    assert.notEqual(run.code, 0);
    assert.match(run.output, /No operator token/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("refuses an operator token with a character that the variable file cannot carry, and sends nothing to OpenBao", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    const run = await runApply(stack, applyArguments(openBao, "kore-nonprod.tfvars"), `made"up\n`);
    assert.notEqual(run.code, 0);
    assert.match(run.output, /cannot carry/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("reads a valid operator token from stdin, prints no token, and applies nothing", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    const run = await runApply(stack, applyArguments(openBao, "kore-nonprod.tfvars"), `${operatorToken}\n`);
    assert.notEqual(run.code, 0);
    assert.match(run.output, /reads the operator token and applies nothing/);
    assert.doesNotMatch(run.output, new RegExp(operatorToken));
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("keeps the operator token out of the shell trace when the caller turns tracing on", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    const run = await runApply(
      stack,
      applyArguments(openBao, "kore-nonprod.tfvars"),
      `${operatorToken}\n`,
      { SHELLOPTS: "xtrace" },
    );
    assert.match(run.output, /reads the operator token and applies nothing/);
    assert.doesNotMatch(run.output, new RegExp(operatorToken));
    assert.doesNotMatch(run.output, /read -rs token/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("clears the TF_, GIT_ and VAULT_ variables before any program starts, so a git wrapper records none", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    const parent = join(stack, "../../../../..");
    const record = join(parent, "git-environment.txt");
    await mkdir(join(parent, "bin"));
    await writeFile(join(parent, "bin", "git"), `#!/bin/sh\nenv >> "${record}"\nexport PATH="$REAL_PATH"\nexec git "$@"\n`, { mode: 0o755 });
    const run = await runApply(stack, applyArguments(openBao, "kore-nonprod.tfvars"), "", {
      PATH: `${join(parent, "bin")}:${process.env.PATH}`,
      REAL_PATH: process.env.PATH ?? "",
      TF_VAR_made_up: "made up",
      GIT_AUTHOR_NAME: "Made Up",
      VAULT_ADDR: "http://127.0.0.1:1",
    });
    assert.match(run.output, /No operator token/);
    assert.doesNotMatch(await readFile(record, "utf8"), /^(TF_|GIT_|VAULT_)/m);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);
