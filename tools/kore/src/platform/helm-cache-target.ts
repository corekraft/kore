import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Component, Repository } from "../config/index.js";
import { chartArchiveTarget } from "./chart-archive.js";
import {
  chartCacheEntry,
  chartCacheLockFile,
  type ChartCacheLock,
  verifiedCachedChart,
} from "./chart-cache.js";
import { helmTarget } from "./helm-target.js";

export function chartTarget(
  repository: Repository,
  component: Component,
  options?: { chartCache?: string },
  componentVersion?: string,
): string {
  const committed = chartArchiveTarget(repository, component, componentVersion);
  if (committed) {
    return committed;
  }
  if (options?.chartCache && component.kind === "helm" && !component.archive) {
    const lockPath = join(repository.root, chartCacheLockFile);
    let lockContent: string;
    try {
      lockContent = readFileSync(lockPath, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
        throw new Error(
          `${chartCacheLockFile} not found. Run \`kore platform fetch-charts --chart-cache <dir>\` to create it.`,
        );
      }
      throw error;
    }
    let lock: ChartCacheLock;
    try {
      lock = JSON.parse(lockContent) as ChartCacheLock;
    } catch {
      throw new Error(
        `${chartCacheLockFile} is not valid JSON. Run \`git checkout -- ${chartCacheLockFile}\` to restore it.`,
      );
    }
    const entry = chartCacheEntry(lock, component.name);
    return verifiedCachedChart(options.chartCache, entry, readFileSync);
  }
  return helmTarget(component);
}
