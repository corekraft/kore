import assert from "node:assert/strict";
import { appendFile, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  applyArguments,
  configuration,
  git,
  resourceCount,
  root,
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

const operatorToken = "made-up-operator-token";

test("takes the operator token as one ephemeral sensitive variable with no default, and gives it to the vault provider", async () => {
  const block = variableBlock(await stackFile("variables.tf"), "operator_token");
  assert.match(block, /ephemeral\s*=\s*true/);
  assert.match(block, /sensitive\s*=\s*true/);
  assert.doesNotMatch(block, /default\s*=/);
  assert.match(await stackFile("main.tf"), /token\s*=\s*var\.operator_token/);
});

test("keeps the suborg list in git, in one named file that holds an explicit list", async () => {
  assert.match(await stackFile("kore-nonprod.tfvars"), /^suborgs\s*=\s*\[/m);
});

test("refuses a run with no suborg list, and sends nothing to OpenBao", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    const run = await runApply(stack, applyArguments(openBao, undefined), `${operatorToken}\n`);
    assert.notEqual(run.code, 0);
    assert.match(run.output, /suborg list/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("refuses a suborg list that git does not track, and sends nothing to OpenBao", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    await writeFile(join(stack, "unlisted.tfvars"), "suborgs = [\"alpha-1\"]\n");
    const run = await runApply(stack, applyArguments(openBao, "unlisted.tfvars"), `${operatorToken}\n`);
    assert.notEqual(run.code, 0);
    assert.match(run.output, /not in git/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("refuses an apply from a head that is not the head of main, and sends nothing to OpenBao", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    await git(stack, ["switch", "--quiet", "-c", "made-up-branch"]);
    await writeFile(join(stack, "scratch-note.txt"), "made up\n");
    await git(stack, ["add", "scratch-note.txt"]);
    await git(stack, ["commit", "--quiet", "--message", "chore: made-up change off main"]);
    const run = await runApply(stack, applyArguments(openBao, "kore-nonprod.tfvars"), `${operatorToken}\n`);
    assert.notEqual(run.code, 0);
    assert.match(run.output, /head of main/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("refuses a file that git ignores when OpenTofu would load it, and sends nothing to OpenBao", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    const checkoutRoot = join(stack, "../../../..");
    await appendFile(join(checkoutRoot, ".git/info/exclude"), "override.tf\n");
    await writeFile(join(stack, "override.tf"), 'variable "made_up" {}\n');
    const run = await runApply(stack, applyArguments(openBao, "kore-nonprod.tfvars"), "");
    assert.notEqual(run.code, 0);
    assert.match(run.output, /OpenTofu would load/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("accepts the state and the .terraform folder that git ignores, and reaches the end of the checks", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    const checkoutRoot = join(stack, "../../../..");
    await appendFile(join(checkoutRoot, ".git/info/exclude"), ".terraform/\n*.tfstate\n*.tfstate.*\n");
    await writeFile(join(stack, "terraform.tfstate"), "{}\n");
    await mkdir(join(stack, ".terraform"));
    await writeFile(join(stack, ".terraform", "marker"), "made up\n");
    const run = await runApply(stack, applyArguments(openBao, "kore-nonprod.tfvars"), "");
    assert.match(run.output, /applies nothing/);
    assert.doesNotMatch(run.output, /OpenTofu would load|Operator token/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("refuses a changed stack file and sends nothing to OpenBao", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    await appendFile(join(stack, "main.tf"), "\n");
    const run = await runApply(stack, applyArguments(openBao, "kore-nonprod.tfvars"), "");
    assert.notEqual(run.code, 0);
    assert.match(run.output, /not committed/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("clears the TF_ and GIT_ variables before any program starts, so a git wrapper records none", async () => {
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
    });
    assert.match(run.output, /applies nothing/);
    assert.doesNotMatch(await readFile(record, "utf8"), /^(TF_|GIT_)/m);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("refuses a file that git hides with assume-unchanged or skip-worktree, and sends nothing to OpenBao", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    const checkoutRoot = join(stack, "../../../..");
    const main = "infra/tofu/stacks/credential-provider/main.tf";
    const tfvars = "infra/tofu/stacks/credential-provider/kore-nonprod.tfvars";
    await appendFile(join(stack, "main.tf"), "\n");
    await git(checkoutRoot, ["update-index", "--assume-unchanged", main]);
    assert.match((await runApply(stack, applyArguments(openBao, "kore-nonprod.tfvars"), "")).output, /git hides/);
    await git(checkoutRoot, ["update-index", "--no-assume-unchanged", main]);
    await git(checkoutRoot, ["checkout", "--", main]);
    await appendFile(join(stack, "kore-nonprod.tfvars"), "\n");
    await git(checkoutRoot, ["update-index", "--skip-worktree", tfvars]);
    assert.match((await runApply(stack, applyArguments(openBao, "kore-nonprod.tfvars"), "")).output, /git hides/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("names a flag that has no value, and exits with code 2", async () => {
  await withApplyFixtures(async ({ stack }) => {
    for (const flag of ["--suborgs", "--vault-address"]) {
      const run = await runApply(stack, [flag], "");
      assert.equal(run.code, 2);
      assert.match(run.output, new RegExp(`\`${flag}\` needs a value`));
    }
  });
}, 300_000);

test("refuses a suborg list outside the stack folder that differs from the head of main, and sends nothing to OpenBao", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    const checkoutRoot = join(stack, "../../../..");
    const outside = join(checkoutRoot, "outside.tfvars");
    await writeFile(outside, "suborgs = []\n");
    await git(checkoutRoot, ["add", "outside.tfvars"]);
    await git(checkoutRoot, ["commit", "--quiet", "--message", "chore: made-up list outside the stack"]);
    await git(checkoutRoot, ["push", "--quiet", "origin", "main"]);
    await writeFile(outside, 'suborgs = ["alpha-1"]\n');
    const run = await runApply(stack, applyArguments(openBao, "../../../../outside.tfvars"), `${operatorToken}\nyes\n`);
    assert.notEqual(run.code, 0);
    assert.match(run.output, /differs from the head of main/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);
