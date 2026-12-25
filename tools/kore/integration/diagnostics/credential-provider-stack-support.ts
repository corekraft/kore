import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { findRoot } from "../../src/config/index.js";

const execFileAsync = promisify(execFile);
export const root = await findRoot();
const stackDirectory = join(root, "infra/tofu/stacks/credential-provider");

export async function stackFile(name: string): Promise<string> {
  return readFile(join(stackDirectory, name), "utf8");
}

export async function configuration(): Promise<string> {
  const names = (await readdir(stackDirectory))
    .filter((name) => name.endsWith(".tf"))
    .sort();
  const texts = await Promise.all(names.map(stackFile));
  return texts.join("\n");
}

export function variableBlock(text: string, name: string): string {
  return (
    new RegExp(`variable "${name}" \\{([\\s\\S]*?)\\n\\}`).exec(text)?.[1] ?? ""
  );
}

export function resourceCount(text: string, type: string): number {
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

export async function tofu(args: readonly string[]): Promise<void> {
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
