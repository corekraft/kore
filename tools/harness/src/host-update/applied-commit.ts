import { readFile } from "node:fs/promises";
import { HostUpdateReadError } from "./read-error.js";

const COMMIT_HASH = /^[0-9a-f]{40}$/;

export async function readAppliedCommit(
  path: string,
): Promise<string | undefined> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if (isMissingFile(error)) {
      return undefined;
    }
    const code = errorCode(error);
    if (code === undefined) {
      throw error;
    }
    throw new HostUpdateReadError(
      `could not read the applied commit file ${path} (${code}); make it a file the updater user can read`,
      { cause: error },
    );
  }
  const commit = text.trim();
  return COMMIT_HASH.test(commit) ? commit : undefined;
}

function isMissingFile(error: unknown): boolean {
  return errorCode(error) === "ENOENT";
}

function errorCode(error: unknown): string | undefined {
  if (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return undefined;
}
