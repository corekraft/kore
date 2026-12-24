import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { parse, parseAllDocuments } from "yaml";
import {
  componentValues,
  loadRepository,
  type Component,
  type Repository,
} from "../../src/config/index.js";
import {
  envOption,
  helmEnv,
  helmTemplateArgs,
  withAbsoluteChart,
} from "../../src/platform/index.js";

const run = promisify(execFile);
const flag = "observability-query-data";

type Json = Record<string, unknown>;

interface PrometheusValues {
  extraScrapeConfigs?: string;
  serverFiles?: { "prometheus.yml"?: { rule_files?: string[] } };
  server?: {
    extraConfigmapMounts?: { configMap: string; mountPath: string }[];
  };
}

interface GrafanaValues {
  datasources?: { "datasources.yaml"?: { datasources: Json[] } };
  dashboardProviders?: Json;
  dashboardsConfigMaps?: Record<string, string>;
}

interface Manifest {
  kind?: string;
  metadata: { name: string };
  data?: Record<string, string>;
}

interface RuleFile {
  groups: { rules: LoadedRule[] }[];
}

interface ScrapeJob {
  job_name: string;
  static_configs: { targets: string[] }[];
}

interface ConfigMap {
  name: string;
  data: Record<string, string>;
}

export interface LoadedRule {
  record?: string;
  expr: string;
}

export interface Observability {
  prometheus: PrometheusValues;
  grafana: GrafanaValues;
  configMaps: ConfigMap[];
}

const isMap = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function merge(base: Json, layer: Json): Json {
  const out: Json = { ...base };
  for (const [key, value] of Object.entries(layer)) {
    const prior = out[key];
    out[key] = isMap(prior) && isMap(value) ? merge(prior, value) : value;
  }
  return out;
}

function componentOf(repository: Repository, name: string): Component {
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === name,
  );
  assert.ok(component, `${name} is a catalog component`);
  return component;
}

async function valuesOf(repository: Repository, name: string): Promise<Json> {
  let values: Json = {};
  for (const path of componentValues(
    repository,
    componentOf(repository, name),
  )) {
    values = merge(
      values,
      parse(await readFile(join(repository.root, path), "utf8")) as Json,
    );
  }
  return values;
}

async function configMapsOf(
  repository: Repository,
  name: string,
): Promise<ConfigMap[]> {
  const component = componentOf(repository, name);
  const { stdout } = await run(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      helmTemplateArgs(repository, component),
    ),
    {
      maxBuffer: 64 * 1024 * 1024,
      ...envOption(helmEnv(repository, component)),
    },
  );
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest) => manifest !== null)
    .filter(({ kind }) => kind === "ConfigMap")
    .map(({ metadata, data }) => ({ name: metadata.name, data: data ?? {} }));
}

export async function observabilityOf(name: string): Promise<Observability> {
  const base = await loadRepository(name);
  const repository = {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, [flag]: true },
    },
  };
  const [prometheus, grafana, config, services] = await Promise.all([
    valuesOf(repository, "prometheus"),
    valuesOf(repository, "grafana"),
    configMapsOf(repository, "kore-observability-config"),
    configMapsOf(repository, "kore-service-observability"),
  ]);
  return { prometheus, grafana, configMaps: [...config, ...services] };
}

const alertFiles = ({ configMaps }: Observability): unknown[] =>
  configMaps
    .filter(({ name }) => /^kore-(service|platform-alert)-rules$/.test(name))
    .flatMap(({ data }) =>
      Object.values(data).map((text) => parse(text) as unknown),
    );

const installedDashboards = ({
  configMaps,
  grafana,
}: Observability): unknown[] => {
  const mounted = Object.values(grafana.dashboardsConfigMaps ?? {});
  return configMaps
    .filter(
      ({ name }) =>
        name.startsWith("kore-dashboard-") || mounted.includes(name),
    )
    .flatMap(({ data }) =>
      Object.values(data).map((text) => parse(text) as unknown),
    );
};

function valuesAt(value: unknown, key: string): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => valuesAt(entry, key));
  }
  if (!isMap(value)) {
    return [];
  }
  return Object.entries(value).flatMap(([name, entry]) =>
    name === key && typeof entry === "string" ? [entry] : valuesAt(entry, key),
  );
}

export const alertExpressions = (observability: Observability): string[] =>
  valuesAt(alertFiles(observability), "expr");

export const dashboardExpressions = (observability: Observability): string[] =>
  valuesAt(installedDashboards(observability), "expr");

function dashboardSources(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(dashboardSources);
  }
  if (!isMap(value)) {
    return [];
  }
  return Object.entries(value).flatMap(([name, entry]) =>
    name === "datasource" ? valuesAt(entry, "uid") : dashboardSources(entry),
  );
}

export const dataSourceUids = (observability: Observability): string[] =>
  [
    ...valuesAt(alertFiles(observability), "datasourceUid"),
    ...dashboardSources(installedDashboards(observability)),
  ].filter((uid) => uid !== "__expr__");

export const declaredDataSources = ({ grafana }: Observability): string[] =>
  valuesAt(grafana.datasources?.["datasources.yaml"]?.datasources ?? [], "uid");

export const providerPaths = (grafana: GrafanaValues): string[] =>
  valuesAt(Object.values(grafana.dashboardProviders ?? {}), "path");

export function loadedRules({
  prometheus,
  configMaps,
}: Observability): LoadedRule[] {
  const files = prometheus.serverFiles?.["prometheus.yml"]?.rule_files ?? [];
  const mounts = prometheus.server?.extraConfigmapMounts ?? [];
  return mounts.flatMap(({ configMap, mountPath }) => {
    const data = configMaps.find(({ name }) => name === configMap)?.data ?? {};
    return Object.entries(data)
      .filter(([key]) => files.includes(`${mountPath}/${key}`))
      .flatMap(([, text]) => (parse(text) as RuleFile).groups)
      .flatMap(({ rules }) => rules);
  });
}

export const recordedNames = (observability: Observability): string[] =>
  loadedRules(observability).flatMap(({ record }) => record ?? []);

export function scrapeJobs({
  prometheus,
}: Observability): Map<string, string[]> {
  const jobs = parse(prometheus.extraScrapeConfigs ?? "[]") as ScrapeJob[];
  return new Map(
    jobs.map(({ job_name: job, static_configs: configs }) => [
      job,
      configs.flatMap(({ targets }) => targets),
    ]),
  );
}

export const namespacesIn = (expressions: readonly string[]): string[] => [
  ...new Set(
    expressions.flatMap((text) =>
      [...text.matchAll(/namespace(?:_name)?="([^"]+--[^"]+)"/g)].map(
        (hit) => hit[1]!,
      ),
    ),
  ),
];
