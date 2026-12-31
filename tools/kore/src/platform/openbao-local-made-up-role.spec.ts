import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const environments = join(repoRoot, "infra/environments");
const flagKey = '"secrets-api-made-up-values"';

function namesMadeUpRole(text: string): boolean {
  return text.split(flagKey).join("").includes("made-up-");
}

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
      if (namesMadeUpRole(await readFile(file, "utf8"))) {
        offenders.push(relative(repoRoot, file));
      }
    }
    expect(
      offenders,
      `These files name a made-up role, which exists only in the local overlay: ${offenders.join(", ")}. Remove the made-up- names from them.`,
    ).toEqual([]);
  });
});

describe("the made-up role check", () => {
  test("refuses a made-up text with made-up-payments", () => {
    expect(namesMadeUpRole("role: made-up-payments")).toBe(true);
  });

  test("refuses a path under kore-workers that holds made-up-payments", () => {
    expect(namesMadeUpRole("path: kore-workers/acme/made-up-payments")).toBe(
      true,
    );
  });

  test("refuses the longer key secrets-api-made-up-values-x", () => {
    expect(namesMadeUpRole('"secrets-api-made-up-values-x": false')).toBe(true);
  });

  test("allows the flag key secrets-api-made-up-values with the value false", () => {
    expect(namesMadeUpRole('"secrets-api-made-up-values": false')).toBe(false);
  });

  test("allows the flag key secrets-api-made-up-values with the value true", () => {
    expect(namesMadeUpRole('"secrets-api-made-up-values": true')).toBe(false);
  });
});
