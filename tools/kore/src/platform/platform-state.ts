import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Repository } from "../config/index.js";

function stateFile(repository: Repository): string {
  return join(
    repository.root,
    ".kore",
    "state",
    `${repository.environment.name}.json`,
  );
}

export async function writePlatformState(
  repository: Repository,
  status: string,
  rolledOutTag?: string,
): Promise<void> {
  const directory = join(repository.root, ".kore", "state");
  await mkdir(directory, { recursive: true });
  await writeFile(
    stateFile(repository),
    JSON.stringify(
      {
        environment: repository.environment.name,
        context: repository.environment.kubeContext,
        status,
        reconciledAt: new Date().toISOString(),
        ...(rolledOutTag === undefined ? {} : { rolledOutTag }),
      },
      null,
      2,
    ),
  );
}

function isMissing(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    (error as { code: unknown }).code === "ENOENT"
  );
}

export async function lastRolledOutTag(
  repository: Repository,
): Promise<string | undefined> {
  let text: string;
  try {
    text = await readFile(stateFile(repository), "utf8");
  } catch (error) {
    if (isMissing(error)) {
      return undefined;
    }
    throw error;
  }
  try {
    const state: unknown = JSON.parse(text);
    const tag = (state as { rolledOutTag?: unknown }).rolledOutTag;
    return typeof tag === "string" ? tag : undefined;
  } catch {
    return undefined;
  }
}
