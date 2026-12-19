import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { flagsYamlOf, type ReleaseFileReader } from "./release-file.js";
import type { ServiceFiles } from "./request-reader.js";

export function fileServiceFiles(
  root: string,
  releases: ReleaseFileReader,
  digest: string,
): ServiceFiles {
  return {
    async read(path) {
      try {
        return await readFile(join(root, path), "utf8");
      } catch (error) {
        if (isMissingFile(error)) {
          return undefined;
        }
        throw error;
      }
    },
    async hasFlagsFile() {
      await flagsYamlOf(releases, digest);
      return true;
    },
  };
}

function isMissingFile(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}
