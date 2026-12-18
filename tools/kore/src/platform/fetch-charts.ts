import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { componentVersion, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { verifyArchiveBytes } from "./chart-archive.js";
import {
  chartCacheEntry,
  chartCacheFileName,
  chartCacheLockFile,
  chartCacheProblems,
  type ChartCacheEntry,
  type ChartCacheLock,
  type ChartPin,
} from "./chart-cache.js";

export function thirdPartyCharts(repository: Repository): ChartPin[] {
  return repository.catalog.components
    .filter(
      (component) =>
        component.kind === "helm" && component.archive === undefined,
    )
    .map((component) => ({
      component: component.name,
      chart: component.chart!,
      repository: component.repository!,
      version: componentVersion(repository, component)!,
    }));
}

function pullArguments(entry: ChartCacheEntry, scratch: string): string[] {
  const version = ["--version", entry.version, "--destination", scratch];
  return entry.repository.startsWith("oci://")
    ? ["pull", entry.repository, ...version]
    : ["pull", entry.chart, "--repo", entry.repository, ...version];
}

async function cachedMatches(
  file: string,
  entry: ChartCacheEntry,
): Promise<boolean> {
  let bytes: Buffer;
  try {
    bytes = await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
  return createHash("sha256").update(bytes).digest("hex") === entry.sha256;
}

async function fetchOne(
  runner: Runner,
  cacheDirectory: string,
  entry: ChartCacheEntry,
): Promise<string> {
  const file = join(cacheDirectory, chartCacheFileName(entry));
  if (await cachedMatches(file, entry)) {
    return file;
  }
  const scratch = await mkdtemp(join(cacheDirectory, ".fetch-"));
  try {
    await runner.run("helm", pullArguments(entry, scratch), { capture: true });
    const pulled = join(scratch, chartCacheFileName(entry));
    verifyArchiveBytes(
      `The chart ${entry.component} ${entry.version} pulled from ${entry.repository}`,
      await readFile(pulled),
      entry.sha256,
      chartCacheLockFile,
      "Nothing was written to the cache. Check the chart's OCI digest in infra/catalog/compatibility.md. To accept a deliberate upgrade, record the new version and sha256 in the lock; otherwise pin the version back in infra/catalog/versions.yaml.",
    );
    await rename(pulled, file);
    return file;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export async function fetchCharts(
  repository: Repository,
  runner: Runner,
  cacheDirectory: string,
): Promise<string[]> {
  const lock = JSON.parse(
    await readFile(join(repository.root, chartCacheLockFile), "utf8"),
  ) as ChartCacheLock;
  const pins = thirdPartyCharts(repository);
  const problems = chartCacheProblems(lock, pins);
  if (problems.length > 0) {
    throw new Error(problems.join("\n"));
  }
  await mkdir(cacheDirectory, { recursive: true });
  const files: string[] = [];
  for (const pin of pins) {
    files.push(
      await fetchOne(
        runner,
        cacheDirectory,
        chartCacheEntry(lock, pin.component),
      ),
    );
  }
  return files;
}
