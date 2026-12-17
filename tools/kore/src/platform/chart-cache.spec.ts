import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import {
  chartCacheEntry,
  chartCacheProblems,
  verifiedCachedChart,
  type ChartCacheEntry,
  type ChartCacheLock,
  type ChartPin,
} from "./chart-cache.js";

const bytes = Buffer.from("chart bytes");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const entry: ChartCacheEntry = {
  component: "cert-manager",
  chart: "cert-manager",
  repository: "oci://quay.io/jetstack/charts/cert-manager",
  version: "1.21.3",
  sha256,
};
const cache = "/cache";
const file = "/cache/cert-manager-1.21.3.tgz";

function digestOf(content: Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

test("a component the lock does not list is refused, and the message names the fetch command", () => {
  expect(() => chartCacheEntry({ charts: [] }, "gatekeeper")).toThrow(
    "gatekeeper is not in infra/catalog/chart-cache.lock.json, so its chart cannot come from the cache. Add its chart, repository, version and sha256 to that file, then run `kore platform fetch-charts --chart-cache <directory>`.",
  );
});

test("a cached archive whose sha256 matches the lock is read from the cache directory", () => {
  const read = vi.fn((_file: string) => bytes);
  expect(verifiedCachedChart(cache, entry, read)).toBe(file);
  expect(read).toHaveBeenCalledWith(file);
});

test("a cached archive whose sha256 differs from the lock is refused, and the message names both hashes and the fetch command", () => {
  const other = Buffer.from("changed bytes");
  expect(() => verifiedCachedChart(cache, entry, () => other)).toThrow(
    `The archive ${file} of cert-manager 1.21.3 has sha256 ${digestOf(other)}, but infra/catalog/chart-cache.lock.json records ${sha256}. Run \`kore platform fetch-charts --chart-cache ${cache}\`, which pulls the chart again and keeps only a file that matches.`,
  );
});

test("a chart missing from the cache is refused, and the message names the fetch command", () => {
  const missing = Object.assign(new Error("no such file"), { code: "ENOENT" });
  expect(() =>
    verifiedCachedChart(cache, entry, () => {
      throw missing;
    }),
  ).toThrow(
    `The chart cert-manager 1.21.3 is not in the chart cache ${cache}. Run \`kore platform fetch-charts --chart-cache ${cache}\` first.`,
  );
});

test("a read failure other than a missing file is not hidden", () => {
  expect(() =>
    verifiedCachedChart(cache, entry, () => {
      throw new Error("EACCES: permission denied");
    }),
  ).toThrow("EACCES: permission denied");
});

test("a lock that drifts from the catalog names each component whose entry is absent, stale or changed", () => {
  const pins: ChartPin[] = [
    {
      component: "cert-manager",
      chart: "cert-manager",
      repository: "oci://quay.io/jetstack/charts/cert-manager",
      version: "1.21.4",
    },
    {
      component: "gatekeeper",
      chart: "gatekeeper",
      repository: "https://open-policy-agent.github.io/gatekeeper/charts",
      version: "3.23.1",
    },
  ];
  const stale: ChartCacheLock = {
    charts: [
      entry,
      { ...entry, component: "retired", chart: "retired", sha256: "0" },
    ],
  };
  expect(chartCacheProblems(stale, pins)).toEqual([
    "cert-manager is pinned to 1.21.4 in infra/catalog/versions.yaml, but infra/catalog/chart-cache.lock.json records 1.21.3. Update its version and sha256 in the lock, then run `kore platform fetch-charts --chart-cache <directory>`.",
    "gatekeeper is not in infra/catalog/chart-cache.lock.json. Add its chart, repository, version and sha256 to that file, then run `kore platform fetch-charts --chart-cache <directory>`.",
    "infra/catalog/chart-cache.lock.json lists retired, which no third-party chart component names. Remove its entry.",
  ]);
});
