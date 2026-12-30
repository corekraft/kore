import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const execFileAsync = promisify(execFile);
const root = await findRoot();
const stackDirectory = join(root, "infra/tofu/stacks/secrets-api");

async function tofu(args: readonly string[]): Promise<string> {
  try {
    const { stdout, stderr } = await execFileAsync(
      "tofu",
      [`-chdir=${stackDirectory}`, ...args, "-no-color"],
      { timeout: 280_000, maxBuffer: 16 * 1024 * 1024 },
    );
    return `${stdout}${stderr}`;
  } catch (error) {
    const output =
      error instanceof Error && "stdout" in error && "stderr" in error
        ? `${String(error.stdout)}${String(error.stderr)}`
        : String(error);
    throw new Error(
      `tofu ${args.join(" ")} failed in the secrets-api stack. Run the same command there to see the failing run.\n${output}`,
    );
  }
}

test("passes its three offline test files, the policy and role file, the target guard file and the expected cluster name file", async () => {
  await tofu(["init", "-backend=false", "-input=false"]);
  const output = await tofu(["test"]);
  expect(output).toContain("policy-and-role.tftest.hcl");
  expect(output).toContain("target-guard.tftest.hcl");
  expect(output).toContain("expected-cluster-name.tftest.hcl");
}, 300_000);
