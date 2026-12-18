import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function cacheStepError(sentence: string, file: string, error: unknown): Error {
  return new Error(
    `${sentence} ${file}: ${errorMessage(error)}. Fix the permissions of the cache folder ${dirname(file)}, then rerun. A rerun is safe: nothing is written to the cache until a chart matches the lock.`,
  );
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
    throw cacheStepError(
      `Could not read the cached copy of the chart ${entry.component} ${entry.version} in the cache file`,
      file,
      error,
    );
  }
  return createHash("sha256").update(bytes).digest("hex") === entry.sha256;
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
  let scratch: string;
  try {
    scratch = await mkdtemp(join(cacheDirectory, ".fetch-"));
  } catch (error) {
    throw cacheStepError(
      `Could not create a scratch folder for the chart ${entry.component} ${entry.version} in the cache file`,
      file,
      error,
    );
  }
  let result: string;
  try {
    result = await pullIntoCache(runner, entry, file, scratch);
  } catch (error) {
    const cleanup = await removeScratch(scratch);
    throw cleanup === undefined
      ? error
      : withCleanupProblem(error, scratch, cleanup);
  }
  const cleanup = await removeScratch(scratch);
  if (cleanup !== undefined) {
    throw leftScratchError(entry, file, scratch, cleanup);
  }
  return result;
}

async function pullIntoCache(
  runner: Runner,
  entry: ChartCacheEntry,
  file: string,
  scratch: string,
): Promise<string> {
  const bytes = await pullArchive(runner, entry, scratch);
  verifyArchiveBytes(
    `The chart ${entry.component} ${entry.version} pulled from ${entry.repository}`,
    bytes,
    entry.sha256,
    chartCacheLockFile,
    "Nothing was written to the cache. Check the chart's OCI digest in infra/catalog/compatibility.md. To accept a deliberate upgrade, record the new version and sha256 in the lock; otherwise pin the version back in infra/catalog/versions.yaml.",
  );
  try {
    await rename(join(scratch, chartCacheFileName(entry)), file);
  } catch (error) {
    throw cacheStepError(
      `Could not move the pulled archive for the chart ${entry.component} ${entry.version} into the cache file`,
      file,
      error,
    );
  }
  return file;
}

async function removeScratch(scratch: string): Promise<string | undefined> {
  try {
    await rm(scratch, { recursive: true, force: true });
    return undefined;
  } catch (error) {
    return errorMessage(error);
  }
}

function withCleanupProblem(
  error: unknown,
  scratch: string,
  cleanup: string,
): Error {
  const first = errorMessage(error).replace(/\.$/, "");
  return new Error(
    `${first}. Cleaning up the scratch folder ${scratch} also failed: ${cleanup}. Remove that folder by hand, then rerun.`,
  );
}

function leftScratchError(
  entry: ChartCacheEntry,
  file: string,
  scratch: string,
  cleanup: string,
): Error {
  return new Error(
    `Could not remove the scratch folder ${scratch} left by the chart ${entry.component} ${entry.version} after its cache file ${file} was written: ${cleanup}. Remove that folder by hand, then rerun. The cache file matches the lock, so a rerun is safe.`,
  );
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
  try {
    await mkdir(cacheDirectory, { recursive: true });
  } catch (error) {
    throw new Error(
      `Could not create the cache folder ${cacheDirectory}: ${errorMessage(error)}. Fix the permissions of its parent folder, then rerun. A rerun is safe: nothing is written to the cache until a chart matches the lock.`,
    );
  }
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
