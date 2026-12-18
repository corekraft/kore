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

function helmTarget(component: Component): string {
  if (component.kind === "local-chart") {
    return component.chart!;
  }
  if (component.repository?.startsWith("oci://")) {
    return component.repository;
  }
  return component.chart!;
}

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
    let lock: ChartCacheLock;
    try {
      lock = JSON.parse(readFileSync(lockPath, "utf8")) as ChartCacheLock;
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
        throw new Error(
          `${chartCacheLockFile} not found. Run \`kore platform fetch-charts --chart-cache <dir>\` to create it.`,
        );
      }
      throw new Error(
        `${chartCacheLockFile} is not valid JSON. Run \`git checkout -- ${chartCacheLockFile}\` to restore it.`,
      );
    }
    const entry = chartCacheEntry(lock, component.name);
    return verifiedCachedChart(options.chartCache, entry, readFileSync);
  }
  return helmTarget(component);
}
