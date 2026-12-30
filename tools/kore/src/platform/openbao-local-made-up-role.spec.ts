import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const environments = join(repoRoot, "infra/environments");

async function filesUnder(directory: string): Promise<string[]> {
  const names = await readdir(directory, { recursive: true });
  const files: string[] = [];
  for (const name of names) {
    const path = join(directory, name);
    if ((await stat(path)).isFile()) {
      files.push(path);
    }
  }
  return files;
}

describe("the made-up role exists only in the local overlay", () => {
  test("no environment other than local names a made-up role or path", async () => {
    const offenders: string[] = [];
    for (const file of await filesUnder(environments)) {
      if (relative(environments, file).startsWith("local/")) {
        continue;
      }
      if ((await readFile(file, "utf8")).includes("made-up-")) {
        offenders.push(relative(repoRoot, file));
      }
    }
    expect(
      offenders,
      `These files name a made-up role, which exists only in the local overlay: ${offenders.join(", ")}. Remove the made-up- names from them.`,
    ).toEqual([]);
  });
});
