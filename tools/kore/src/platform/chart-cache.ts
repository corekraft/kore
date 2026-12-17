import { readFileSync } from "node:fs";
import { join } from "node:path";
import { verifyArchiveBytes } from "./chart-archive.js";

export const chartCacheLockFile = "infra/catalog/chart-cache.lock.json";

export interface ChartCacheEntry {
  component: string;
  chart: string;
  repository: string;
  version: string;
  sha256: string;
  ociDigest?: string;
}

export interface ChartCacheLock {
  charts: ChartCacheEntry[];
}

export interface ChartPin {
  component: string;
  chart: string;
  repository: string;
  version: string;
}

const fetchCommand = "`kore platform fetch-charts --chart-cache <directory>`";

export function chartCacheFileName(entry: {
  chart: string;
  version: string;
}): string {
  return `${entry.chart}-${entry.version}.tgz`;
}

export function chartCacheEntry(
  lock: ChartCacheLock,
  component: string,
): ChartCacheEntry {
  const entry = lock.charts.find(
    (candidate) => candidate.component === component,
  );
  if (entry === undefined) {
    throw new Error(
      `${component} is not in ${chartCacheLockFile}, so its chart cannot come from the cache. Add its chart, repository, version and sha256 to that file, then run ${fetchCommand}.`,
    );
  }
  return entry;
}

export function verifiedCachedChart(
  cacheDirectory: string,
  entry: ChartCacheEntry,
  read: (file: string) => Buffer = readFileSync,
): string {
  const file = join(cacheDirectory, chartCacheFileName(entry));
  let bytes: Buffer;
  try {
    bytes = read(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(
        `The chart ${entry.component} ${entry.version} is not in the chart cache ${cacheDirectory}. Run \`kore platform fetch-charts --chart-cache ${cacheDirectory}\` first.`,
      );
    }
    throw error;
  }
  verifyArchiveBytes(
    `The archive ${file} of ${entry.component} ${entry.version}`,
    bytes,
    entry.sha256,
    chartCacheLockFile,
    `Run \`kore platform fetch-charts --chart-cache ${cacheDirectory}\`, which pulls the chart again and keeps only a file that matches.`,
  );
  return file;
}

export function chartCacheProblems(
  lock: ChartCacheLock,
  pins: ChartPin[],
): string[] {
  const problems: string[] = [];
  for (const pin of pins) {
    const entry = lock.charts.find(
      (candidate) => candidate.component === pin.component,
    );
    if (entry === undefined) {
      problems.push(
        `${pin.component} is not in ${chartCacheLockFile}. Add its chart, repository, version and sha256 to that file, then run ${fetchCommand}.`,
      );
    } else if (entry.version !== pin.version) {
      problems.push(
        `${pin.component} is pinned to ${pin.version} in infra/catalog/versions.yaml, but ${chartCacheLockFile} records ${entry.version}. Update its version and sha256 in the lock, then run ${fetchCommand}.`,
      );
    }
  }
  for (const entry of lock.charts) {
    if (!pins.some((pin) => pin.component === entry.component)) {
      problems.push(
        `${chartCacheLockFile} lists ${entry.component}, which no third-party chart component names. Remove its entry.`,
      );
    }
  }
  return problems;
}
