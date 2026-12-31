import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { exists } from "./files.js";
import type { Repository } from "./types.js";

export function applicationValues(
  repository: Pick<Repository, "environment">,
  application: string,
): string[] {
  return [...(repository.environment.applicationValues?.[application] ?? [])];
}

async function applicationNames(root: string): Promise<Set<string>> {
  try {
    const entries = await readdir(join(root, "apps"), {
      withFileTypes: true,
    });
    return new Set(
      entries
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return new Set();
    }
    throw error;
  }
}

export async function applicationValuesErrors(
  repository: Pick<Repository, "root" | "environment">,
): Promise<string[]> {
  const entries = Object.entries(
    repository.environment.applicationValues ?? {},
  );
  if (entries.length === 0) {
    return [];
  }
  const known = await applicationNames(repository.root);
  const unknown = entries
    .filter(([application]) => !known.has(application))
    .map(
      ([application]) =>
        `environment.applicationValues names unknown application ${application}; list the name in the catalog of applications, or remove the entry`,
    );
  const candidates = entries
    .filter(([application]) => known.has(application))
    .flatMap(([application, paths]) =>
      paths.map((path) => ({ application, path })),
    );
  const present = await Promise.all(
    candidates.map(({ path }) => exists(join(repository.root, path))),
  );
  const missing = candidates
    .filter((_, index) => !present[index])
    .map(
      ({ application, path }) =>
        `${application}: environment application values file does not exist: ${path}; create the file, or remove the entry`,
    );
  return [...unknown, ...missing];
}
