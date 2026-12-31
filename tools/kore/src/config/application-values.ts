import { readdir } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import { exists } from "./files.js";
import type { Repository } from "./types.js";

async function applicationNames(root: string): Promise<Set<string>> {
  try {
    const entries = await readdir(join(root, "apps"), {
      withFileTypes: true,
    });
    return new Set(
      entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return new Set();
    }
    throw error;
  }
}

const isPathList = (paths: unknown): paths is string[] =>
  Array.isArray(paths) && paths.every((path) => typeof path === "string");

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
        `environment.applicationValues names unknown application ${application}; use the name of a folder below apps/, or remove the entry`,
    );
  const malformed = entries
    .filter(([application]) => known.has(application))
    .filter(([, paths]) => !isPathList(paths))
    .map(
      ([application]) =>
        `${application}: environment applicationValues must be a list of file paths; write the entry as a list of repository-relative paths, or remove it`,
    );
  const candidates: {
    application: string;
    path: string;
    resolved: string;
  }[] = [];
  const pathErrors: string[] = [];
  for (const [application, paths] of entries) {
    if (!known.has(application) || !isPathList(paths)) {
      continue;
    }
    for (const path of paths) {
      if (isAbsolute(path)) {
        pathErrors.push(
          `${application}: environment application values path is absolute: ${path}; use a path relative to the repository root, or remove the entry`,
        );
        continue;
      }
      const resolved = resolve(repository.root, path);
      const inner = relative(repository.root, resolved);
      if (inner.startsWith("..") || isAbsolute(inner)) {
        pathErrors.push(
          `${application}: environment application values path leaves the repository root: ${path}; use a path inside the repository, or remove the entry`,
        );
        continue;
      }
      candidates.push({ application, path, resolved });
    }
  }
  const present = await Promise.all(
    candidates.map(({ resolved }) => exists(resolved)),
  );
  const missing = candidates
    .filter((_, index) => !present[index])
    .map(
      ({ application, path }) =>
        `${application}: environment application values file does not exist: ${path}; create the file, or remove the entry`,
    );
  return [...unknown, ...malformed, ...pathErrors, ...missing];
}
