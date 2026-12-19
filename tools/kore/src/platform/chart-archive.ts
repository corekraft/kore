import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Component, Repository } from "../config/index.js";

export function chartArchiveTarget(
  repository: Repository,
  component: Component,
  version: string | undefined,
  read: (file: string) => Buffer = readFileSync,
): string | undefined {
  const archive = component.archive;
  if (archive === undefined) {
    return undefined;
  }
  if (version === undefined) {
    throw new Error(
      `${component.name} names an archive but has no pinned version. Set its version in infra/catalog/versions.yaml.`,
    );
  }
  const pull = `helm pull ${component.repository} --version ${version} --destination infra/catalog/charts`;
  const wanted = `${component.chart}-${version}.tgz`;
  if (basename(archive.path) !== wanted) {
    throw new Error(
      `${component.name} is pinned to ${version}, but its archive ${archive.path} is for another version. Run \`${pull}\`, commit infra/catalog/charts/${wanted}, and set archive.path and archive.sha256 in infra/catalog/components.yaml.`,
    );
  }
  const file = join(repository.root, archive.path);
  const described = `The archive ${archive.path} of ${component.name} ${version}`;
  let bytes: Buffer;
  try {
    bytes = read(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(
        `${described} is not in the repository. Run \`${pull}\` and commit the file.`,
      );
    }
    throw error;
  }
  verifyArchiveBytes(
    described,
    bytes,
    archive.sha256,
    "infra/catalog/components.yaml",
    `Restore the file with \`git checkout -- ${archive.path}\`. For a deliberate upgrade, pull the chart again, check its OCI digest against infra/catalog/compatibility.md, and record the new sha256.`,
  );
  return file;
}

export function verifyArchiveBytes(
  described: string,
  bytes: Buffer,
  recorded: string,
  recordedIn: string,
  fix: string,
): void {
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== recorded) {
    throw new Error(
      `${described} has sha256 ${actual}, but ${recordedIn} records ${recorded}. ${fix}`,
    );
  }
}
