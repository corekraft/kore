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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const restoreLock = `Restore it with git checkout -- ${chartCacheLockFile}, then rerun.`;

function isChartList(parsed: unknown): parsed is ChartCacheLock {
  return (
    typeof parsed === "object" &&
    parsed !== null &&
    Array.isArray((parsed as { charts?: unknown }).charts)
  );
}

async function readLock(repository: Repository): Promise<ChartCacheLock> {
  let text: string;
  try {
    text = await readFile(join(repository.root, chartCacheLockFile), "utf8");
  } catch (error) {
    throw new Error(
      `${chartCacheLockFile} cannot be read: ${errorMessage(error)}. ${restoreLock}`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${chartCacheLockFile} is not valid JSON. ${restoreLock}`);
  }
  if (!isChartList(parsed)) {
    throw new Error(
      `${chartCacheLockFile} has no charts array. ${restoreLock}`,
    );
  }
  return parsed;
}

async function pullArchive(
  runner: Runner,
  entry: ChartCacheEntry,
  scratch: string,
): Promise<Buffer> {
  try {
    await runner.run("helm", pullArguments(entry, scratch), { capture: true });
    return await readFile(join(scratch, chartCacheFileName(entry)));
  } catch (error) {
    throw new Error(
      `Could not pull the chart ${entry.component} ${entry.version} from ${entry.repository} with helm. Check network access to ${entry.repository}, and install helm if the helm command is missing. Nothing was written to the cache, so a rerun is safe. Cause: ${errorMessage(error)}`,
    );
  }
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
    const bytes = await pullArchive(runner, entry, scratch);
    verifyArchiveBytes(
      `The chart ${entry.component} ${entry.version} pulled from ${entry.repository}`,
      bytes,
      entry.sha256,
      chartCacheLockFile,
      "Nothing was written to the cache. Check the chart's OCI digest in infra/catalog/compatibility.md. To accept a deliberate upgrade, record the new version and sha256 in the lock; otherwise pin the version back in infra/catalog/versions.yaml.",
    );
    await rename(join(scratch, chartCacheFileName(entry)), file);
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
  const lock = await readLock(repository);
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
