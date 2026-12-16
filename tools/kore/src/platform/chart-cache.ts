import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import type { Component } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";

export interface ChartPin {
  name: string;
  repository: string;
  version: string;
}

export interface PullOptions {
  wait?: (milliseconds: number) => Promise<void>;
  exists?: (path: string) => boolean;
}

const pullTries = 5;
const firstWaitMilliseconds = 5_000;
const retriedStatuses: readonly RegExp[] = [/^401$/, /^429$/, /^5\d\d$/];

const statusPatterns: readonly RegExp[] = [
  /status code:? (\d{3})\b/i,
  /:\s(\d{3}) [A-Z][A-Za-z]+/,
];

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function httpStatus(message: string): string | undefined {
  for (const pattern of statusPatterns) {
    const found = pattern.exec(message)?.[1];
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

function describe(pin: ChartPin): string {
  return `Chart ${pin.name} ${pin.version}`;
}

function refusal(pin: ChartPin, status: string | undefined, tries: number) {
  const chart = `${describe(pin)} (${pin.repository}) could not be pulled`;
  if (status === "401" || status === "429") {
    return new Error(
      `${chart} after ${tries} tries: HTTP ${status}. The registry refused an anonymous pull. Rerun the job in a few minutes; the charts that were pulled stay in the cache.`,
    );
  }
  if (status !== undefined && status.startsWith("5")) {
    return new Error(
      `${chart} after ${tries} tries: HTTP ${status}. The registry is unavailable. Rerun the job in a few minutes; the charts that were pulled stay in the cache.`,
    );
  }
  return new Error(
    `${chart}: HTTP ${status}. Check the pinned version and the chart repository in infra/catalog.`,
  );
}

export function chartCachePath(directory: string, pin: ChartPin): string {
  return join(directory, `${basename(pin.repository)}-${pin.version}.tgz`);
}

export async function pullChart(
  runner: Runner,
  pin: ChartPin,
  directory: string,
  options: PullOptions = {},
): Promise<void> {
  const wait = options.wait ?? sleep;
  for (let attempt = 1; ; attempt += 1) {
    try {
      await runner.run(
        "helm",
        [
          "pull",
          pin.repository,
          "--version",
          pin.version,
          "--destination",
          directory,
        ],
        { capture: true },
      );
      return;
    } catch (error) {
      if (!(error instanceof CommandError)) {
        throw error;
      }
      const message = error.result.stderr.trim() || error.result.stdout.trim();
      const status = httpStatus(message);
      if (status === undefined) {
        throw new Error(
          `${describe(pin)} (${pin.repository}) could not be pulled: no HTTP status in the helm message \`${message}\`.`,
        );
      }
      const retried = retriedStatuses.some((pattern) => pattern.test(status));
      if (!retried || attempt === pullTries) {
        throw refusal(pin, status, attempt);
      }
      await wait(firstWaitMilliseconds * 2 ** (attempt - 1));
    }
  }
}

export async function pullPinnedCharts(
  runner: Runner,
  pins: readonly ChartPin[],
  directory: string,
  options: PullOptions = {},
): Promise<void> {
  const exists = options.exists ?? existsSync;
  for (const pin of pins) {
    const path = chartCachePath(directory, pin);
    if (exists(path)) {
      continue;
    }
    await pullChart(runner, pin, directory, options);
    if (!exists(path)) {
      throw new Error(
        `${describe(pin)} was pulled but ${path} does not exist. The chart name in its Chart.yaml differs from the last name of its repository.`,
      );
    }
  }
}

export function cachedChartTarget(
  directory: string,
  pin: ChartPin,
  exists: (path: string) => boolean,
): string {
  const path = chartCachePath(directory, pin);
  if (!exists(path)) {
    throw new Error(
      `The chart cache ${directory} has no ${pin.name} ${pin.version} at ${path}. Run \`npm --prefix tools/kore run charts:pull -- ${directory}\` to fill it, or unset KORE_CHART_CACHE to render from the registry.`,
    );
  }
  return path;
}

export function cachedChart(
  component: Component,
  version: string | undefined,
  cache = process.env.KORE_CHART_CACHE,
  exists = existsSync,
): string | undefined {
  if (
    !cache ||
    version === undefined ||
    component.kind !== "helm" ||
    !component.repository?.startsWith("oci://")
  ) {
    return undefined;
  }
  const pin = {
    name: component.name,
    repository: component.repository,
    version,
  };
  return cachedChartTarget(cache, pin, exists);
}

export function ociChartPins(
  components: readonly Component[],
  versionOf: (component: Component) => string | undefined,
): ChartPin[] {
  return components.flatMap((component) => {
    const version = versionOf(component);
    if (
      component.kind !== "helm" ||
      !component.repository?.startsWith("oci://") ||
      version === undefined
    ) {
      return [];
    }
    return [
      { name: component.name, repository: component.repository, version },
    ];
  });
}
