import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { servicesDirectory, type Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import {
  artifactsFor,
  parseRelease,
  type Artifact,
  type ServiceRelease,
} from "./image-copy-plan.js";

const releaseSuffix = ".release.json";
const absentInCommit = /does not exist in |exists on disk, but not in /;

async function currentReleases(
  root: string,
  directory: string,
): Promise<{ path: string; release: ServiceRelease }[]> {
  let names: string[];
  try {
    names = await readdir(join(root, directory));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
  const out: { path: string; release: ServiceRelease }[] = [];
  for (const name of names
    .filter((entry) => entry.endsWith(releaseSuffix))
    .sort()) {
    const path = `${directory}/${name}`;
    const text = await readFile(join(root, path), "utf8");
    let manifest: unknown;
    try {
      manifest = JSON.parse(text) as unknown;
    } catch (error) {
      throw new Error(
        `${path}: the release file must be strict JSON (JSON-compatible YAML): ${String(error)}`,
      );
    }
    const release = parseRelease(manifest, path);
    const stem = name.slice(0, -releaseSuffix.length);
    if (release.service !== stem) {
      throw new Error(
        `${path}: metadata.name must equal the file name without ${releaseSuffix}, which is ${stem}`,
      );
    }
    out.push({ path, release });
  }
  return out;
}

async function historyOf(
  runner: Runner,
  root: string,
  ref: string,
  path: string,
): Promise<ServiceRelease[]> {
  let log: string;
  try {
    log = (
      await runner.run("git", ["log", "--format=%H", ref, "--", path], {
        capture: true,
        cwd: root,
      })
    ).stdout;
  } catch (error) {
    if (error instanceof CommandError) {
      throw new Error(
        `the revert targets read the history of ${ref}, which this checkout cannot read: ${error.result.stderr.trim()}. To fix: fetch or create the local ${ref} branch, then rerun the copy.`,
      );
    }
    throw error;
  }
  const releases: ServiceRelease[] = [];
  for (const sha of log.split("\n").filter((line) => line !== "")) {
    let text: string;
    try {
      text = (
        await runner.run("git", ["show", `${sha}:${path}`], {
          capture: true,
          cwd: root,
        })
      ).stdout;
    } catch (error) {
      if (error instanceof CommandError) {
        if (absentInCommit.test(error.result.stderr)) {
          continue;
        }
        throw new Error(
          `${sha}:${path}: git could not read the release file: ${error.result.stderr.trim()}. To fix: repair or refetch the checkout, then rerun the copy.`,
        );
      }
      throw error;
    }
    let manifest: unknown;
    try {
      manifest = JSON.parse(text) as unknown;
    } catch (error) {
      throw new Error(
        `${sha}:${path}: the release file must be strict JSON (JSON-compatible YAML): ${String(error)}`,
      );
    }
    releases.push(parseRelease(manifest, `${sha}:${path}`));
  }
  return releases;
}

export async function releaseArtifacts(
  runner: Runner,
  repository: Repository,
  ref: string,
): Promise<Artifact[]> {
  const directory = servicesDirectory(repository.environment.name);
  const current = await currentReleases(repository.root, directory);
  const histories = new Map<string, ServiceRelease[]>();
  for (const { path, release } of current) {
    histories.set(
      release.service,
      await historyOf(runner, repository.root, ref, path),
    );
  }
  return artifactsFor(
    current.map((entry) => entry.release),
    (service) => histories.get(service) ?? [],
  );
}
