import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Component, Repository } from "../config/index.js";
import {
  chartCacheEntry,
  chartCacheLockFile,
  type ChartCacheLock,
  verifiedCachedChart,
} from "./chart-cache.js";

export function usesChartCache(
  component: Component,
  chartCache: string | undefined,
): chartCache is string {
  return Boolean(chartCache) && component.kind === "helm" && !component.archive;
}

export function cachedChartTarget(
  repository: Repository,
  component: Component,
  chartCache: string | undefined,
): string | undefined {
  if (!usesChartCache(component, chartCache)) {
    return undefined;
  }
  const lock = readChartCacheLock(repository.root);
  return verifiedCachedChart(
    chartCache,
    chartCacheEntry(lock, component.name),
    readFileSync,
  );
}

function readChartCacheLock(root: string): ChartCacheLock {
  let content: string;
  try {
    content = readFileSync(join(root, chartCacheLockFile), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
    throw new Error(
      `${chartCacheLockFile} not found. It is committed with the catalog: restore it with \`git checkout -- ${chartCacheLockFile}\`.`,
    );
  }
  try {
    return JSON.parse(content) as ChartCacheLock;
  } catch {
    throw new Error(
      `${chartCacheLockFile} is not valid JSON. Run \`git checkout -- ${chartCacheLockFile}\` to restore it.`,
    );
  }
}
