import assert from "node:assert/strict";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  applyArguments,
  failingGit,
  failingGrep,
  git,
  type Refusal,
  runApply,
  withApplyFixtures,
} from "./credential-provider-stack-support.js";

const stackPath = "infra/tofu/stacks/credential-provider";

const cleanRefusals: Refusal[] = [
  {
    name: "refuses a file that git ignores when OpenTofu would load it, and sends nothing to OpenBao",
    arrange: async (stack) => {
      await appendFile(join(stack, "../../../../.git/info/exclude"), "override.tf\n");
      await writeFile(join(stack, "override.tf"), 'variable "made_up" {}\n');
    },
    args: (openBao) => applyArguments(openBao, "kore-nonprod.tfvars"),
    message: /OpenTofu would load/,
  },
  {
    name: "refuses a changed stack file and sends nothing to OpenBao",
    arrange: async (stack) => appendFile(join(stack, "main.tf"), "\n"),
    args: (openBao) => applyArguments(openBao, "kore-nonprod.tfvars"),
    message: /not committed/,
  },
  {
    name: "refuses an untracked file even when git is set to hide untracked files",
    arrange: async (stack) => {
      await git(join(stack, "../../../.."), ["config", "status.showUntrackedFiles", "no"]);
      await writeFile(join(stack, "extra.tf"), 'variable "made_up" {}\n');
    },
    args: (openBao) => applyArguments(openBao, "kore-nonprod.tfvars"),
    message: /not committed/,
  },
  {
    name: "refuses a stack file that git hides with assume-unchanged, and sends nothing to OpenBao",
    arrange: async (stack) => {
      await appendFile(join(stack, "main.tf"), "\n");
      await git(join(stack, "../../../.."), ["update-index", "--assume-unchanged", `${stackPath}/main.tf`]);
    },
    args: (openBao) => applyArguments(openBao, "kore-nonprod.tfvars"),
    message: /git hides/,
  },
  {
    name: "refuses a suborg list that git hides with skip-worktree, and sends nothing to OpenBao",
    arrange: async (stack) => {
      await appendFile(join(stack, "kore-nonprod.tfvars"), "\n");
      await git(join(stack, "../../../.."), ["update-index", "--skip-worktree", `${stackPath}/kore-nonprod.tfvars`]);
    },
    args: (openBao) => applyArguments(openBao, "kore-nonprod.tfvars"),
    message: /git hides/,
  },
  {
    name: "refuses when the git status of the stack cannot run, and says the check could not run",
    env: (stack) => failingGit(stack, "untracked-files=all"),
    args: (openBao) => applyArguments(openBao, "kore-nonprod.tfvars"),
    message: /could not run/,
    code: 2,
  },
  {
    name: "refuses when git ls-files -v cannot run, and says the check could not run",
    env: (stack) => failingGit(stack, "ls-files -v"),
    args: (openBao) => applyArguments(openBao, "kore-nonprod.tfvars"),
    message: /could not run/,
    code: 2,
  },
  {
    name: "refuses when grep cannot run on the unexpected-paths check, and says the check could not run",
    env: (stack) => failingGrep(stack, "!!"),
    args: (openBao) => applyArguments(openBao, "kore-nonprod.tfvars"),
    message: /could not run/,
    code: 2,
  },
  {
    name: "refuses when grep cannot run on the hidden-bits check, and says the check could not run",
    env: (stack) => failingGrep(stack, "[a-zS]"),
    args: (openBao) => applyArguments(openBao, "kore-nonprod.tfvars"),
    message: /could not run/,
    code: 2,
  },
];

test.each(cleanRefusals)("$name", async (refusal) => {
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
