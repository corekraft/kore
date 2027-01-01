import { execFile } from "node:child_process";
import { cp, copyFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { findRoot } from "../../src/config/index.js";

const execFileAsync = promisify(execFile);
const root = await findRoot();

export const stackDirectory = join(root, "infra/tofu/stacks/openbao-vault");
export const nonprodName = "kore-nonprod";

const stackFiles = [
  "main.tf",
  "outputs.tf",
  "variables.tf",
  "versions.tf",
  ".terraform.lock.hcl",
  "kore-suborgs-policy.hcl.tftpl",
  "openbao-snapshot-policy.hcl",
  "dump-signing-policy.hcl",
  "signin-test-job-policy.hcl",
  "signin-test-sweeper-policy.hcl",
];
const token = ["fake", "placeholder"].join("-");

export const address = (port: number): string => `http://127.0.0.1:${port}`;

export async function workdir(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "openbao-vault-"));
  for (const file of stackFiles) {
    await copyFile(join(stackDirectory, file), join(directory, file));
  }
  await cp(join(stackDirectory, "tests"), join(directory, "tests"), {
    recursive: true,
  });
  return directory;
}

export function runnerEnvironment(
  inherited: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(inherited).filter(([key]) => !key.startsWith("VAULT_")),
  );
}

export async function tofu(
  directory: string,
  targetAddress: string,
  args: string[],
): Promise<{ code: number; out: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(
      "tofu",
      [`-chdir=${directory}`, ...args, "-no-color"],
      {
        env: {
          ...runnerEnvironment(process.env),
          VAULT_TOKEN: token,
          TF_VAR_vault_address: targetAddress,
          TF_VAR_expected_cluster_name: nonprodName,
          TF_VAR_kubernetes_ca_cert: "example-ca-certificate",
        },
        timeout: 280_000,
        maxBuffer: 16 * 1024 * 1024,
      },
    );
    return { code: 0, out: `${stdout}${stderr}` };
  } catch (error) {
    return resultOfFailure(error);
  }
}

export function resultOfFailure(error: unknown): {
  code: number;
  out: string;
} {
  const failure = error as {
    code?: unknown;
    stdout?: string;
    stderr?: string;
  };
  if (typeof failure.code !== "number") {
    throw error;
  }
  return {
    code: failure.code,
    out: `${failure.stdout ?? ""}${failure.stderr ?? ""}`,
  };
}

export async function initialised(
  port: number,
  name: string,
): Promise<{ directory: string; targetAddress: string }> {
  const directory = await workdir();
  const targetAddress = address(port);
  const init = await tofu(directory, targetAddress, [
    "init",
    "-backend=false",
    "-input=false",
  ]);
  if (init.code !== 0) {
    throw new Error(`tofu init failed for ${name}: ${init.out}`);
  }
  return { directory, targetAddress };
}
