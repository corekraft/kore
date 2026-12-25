import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type * as Yaml from "yaml";
import { loadYaml, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

export interface PortabilityReport {
  environment: string;
  applications: string[];
}

const providerSpecific =
  /\b(?:minikube|eks|gke|aks|azure|aws|gcp)\b|(?<![a-z0-9])(?:k3d|k3s|local_path)(?![a-z0-9])|rancher\.io\/local-path|\b(?:storageClassName|provisioner)\s*:\s*["']?local-path(?![\w-])/i;
const providerHint =
  "move provider names into the environment overlay; Applications use open standards";
const environmentOverlay =
  /(?:infra\/environments\/|values\/local|local\.ya?ml)/i;
const platformChartFlag = "platform-chart-portability";

interface PlatformChart {
  group: string;
  name: string;
  directory: string;
}

async function filesIn(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await filesIn(path)));
    } else {
      files.push(path);
    }
  }
  return files;
}

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException).code;
}

async function subdirectoriesOf(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

async function platformCharts(root: string): Promise<PlatformChart[]> {
  const infra = join(root, "infra");
  let groups: string[];
  try {
    groups = await subdirectoriesOf(infra);
  } catch (error) {
    if (errorCode(error) !== "ENOENT") {
      throw error;
    }
    throw new Error(
      `no infra directory at ${infra}; run from the repository root or turn off ${platformChartFlag}`,
    );
  }
  const charts: PlatformChart[] = [];
  for (const group of groups) {
    for (const name of await subdirectoriesOf(join(infra, group))) {
      const directory = join(infra, group, name);
      try {
        await readFile(join(directory, "Chart.yaml"), "utf8");
      } catch (error) {
        if (errorCode(error) === "ENOENT") {
          continue;
        }
        throw error;
      }
      charts.push({ group, name, directory });
    }
  }
  return charts;
}

function withoutDeclaredGroups(contents: string, groups: string[]): string {
  return groups.reduce((text, group) => text.split(group).join(""), contents);
}

const yamlName = /\.ya?ml$/;

function isUpstreamYaml(chart: PlatformChart, path: string): boolean {
  return (
    chart.group === "charts" &&
    path.startsWith(`${join(chart.directory, "upstream")}/`) &&
    yamlName.test(path)
  );
}

const yamlRefusal =
  "Cannot check portability of an upstream chart file: the package yaml is not installed. Run npm ci in tools/kore, then run the command again.";

function takeYamlText(yaml: typeof Yaml, node: unknown): string | undefined {
  if (
    !yaml.isPair(node) ||
    !yaml.isScalar(node.key) ||
    !yaml.isScalar(node.value)
  ) {
    return undefined;
  }
  const { key, value } = node;
  if (!yamlName.test(String(key.value)) || typeof value.value !== "string") {
    return undefined;
  }
  const text = value.value;
  value.value = "";
  return text;
}

async function withoutCommentsOneLevelDeep(contents: string): Promise<string> {
  const yaml = await loadYaml(yamlRefusal);
  const texts: string[] = [];
  const file = withoutYamlComments(yaml, contents, (node) => {
    const text = takeYamlText(yaml, node);
    if (text !== undefined) {
      texts.push(text);
    }
  });
  return [file, ...texts.map((text) => withoutYamlComments(yaml, text))].join(
    "\n",
  );
}

function withoutYamlComments(
  yaml: typeof Yaml,
  contents: string,
  onNode: (node: unknown) => void = () => undefined,
): string {
  try {
    const documents = yaml.parseAllDocuments(contents);
    const clean = documents.every(
      (document) =>
        document.errors.length === 0 && document.warnings.length === 0,
    );
    if (!clean) {
      return contents;
    }
    for (const document of documents) {
      document.comment = null;
      document.commentBefore = null;
      yaml.visit(document, (_key, node) => {
        const commented = node as {
          comment?: unknown;
          commentBefore?: unknown;
        };
        if (node !== null && typeof node === "object") {
          commented.comment = null;
          commented.commentBefore = null;
        }
        onNode(node);
      });
    }
    return documents
      .map((document) => document.toString({ lineWidth: 0 }))
      .join("---\n");
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith("Unresolved alias")
    ) {
      return contents;
    }
    throw error;
  }
}

async function scanPlatformChart(
  chart: PlatformChart,
  declaredGroups: string[],
): Promise<void> {
  for (const path of await filesIn(chart.directory)) {
    const raw = await readFile(path, "utf8");
    const uncommented = isUpstreamYaml(chart, path)
      ? await withoutCommentsOneLevelDeep(raw)
      : raw;
    const contents = withoutDeclaredGroups(uncommented, declaredGroups);
    const match = contents.match(providerSpecific);
    if (match) {
      throw new Error(
        `${chart.name}: provider-specific reference ${match[0]} in ${path}; ${providerHint}`,
      );
    }
  }
}

async function renderCommon(
  runner: Runner,
  application: string,
  chart: string,
  chartDirectory: string,
): Promise<void> {
  let stdout: string;
  try {
    ({ stdout } = await runner.run(
      "helm",
      ["template", `${application}-${chart}`, chartDirectory],
      { capture: true },
    ));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${application}: ${chart} chart does not render with common values: ${reason}`,
    );
  }
  const match = stdout.match(providerSpecific);
  if (match) {
    throw new Error(
      `${application}: rendered ${chart} chart has provider-specific output ${match[0]}; ${providerHint}`,
    );
  }
}

const chartsPending = new Map<string, string>([
  [
    "undercurrent",
    "its charts land in the slice of [spec(undercurrent): Steps 12 to 17 make Undercurrent a platform service and a glanceable factory view](https://github.com/corekraft/kore/issues/6771) that adds them",
  ],
  [
    "lanes",
    "its charts land in a later slice of [Map: the first slice of Lanes, all dark (claims, weights, requests, rules, the owner digest and the lanes view)](https://github.com/corekraft/kore/issues/7447) that adds them",
  ],
  [
    "credential-provider",
    "it has no chart yet: [the credential provider decides one fetch for one actor](https://github.com/corekraft/kore/issues/8389) starts no server and names no chart, and a later ticket adds them",
  ],
]);

async function hasResourcesChart(root: string, name: string): Promise<boolean> {
  try {
    await readFile(
      join(root, "apps", name, "charts", "resources", "Chart.yaml"),
      "utf8",
    );
    return true;
  } catch (error) {
    if (errorCode(error) !== "ENOENT") {
      throw error;
    }
    return false;
  }
}

async function applicationNames(root: string): Promise<string[]> {
  let entries: string[];
  try {
    entries = (await readdir(join(root, "apps"), { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && /^[a-z0-9-]+$/.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch {
    throw new Error("portability validation requires an apps directory");
  }
  for (const name of entries) {
    if (chartsPending.has(name) && (await hasResourcesChart(root, name))) {
      throw new Error(
        `${name}: has a resources chart at apps/${name}/charts/resources/Chart.yaml, so remove it from chartsPending in tools/kore/src/diagnostics/portability.ts`,
      );
    }
  }
  const applications = entries.filter((name) => !chartsPending.has(name));
  if (!applications.length) {
    throw new Error("portability validation found no applications");
  }
  return applications;
}

export async function validatePortability(
  repository: Repository,
  runner: Runner,
): Promise<PortabilityReport> {
  const appsDirectory = join(repository.root, "apps");
  const applications = await applicationNames(repository.root);

  for (const application of applications) {
    for (const chart of ["resources", "workload"]) {
      const chartDirectory = join(appsDirectory, application, "charts", chart);
      try {
        await readFile(join(chartDirectory, "Chart.yaml"), "utf8");
      } catch {
        throw new Error(`${application}: missing ${chart} chart`);
      }
      for (const path of await filesIn(chartDirectory)) {
        const contents = await readFile(path, "utf8");
        const providerMatch = contents.match(providerSpecific);
        if (providerMatch) {
          throw new Error(
            `${application}: provider-specific reference ${providerMatch[0]} in ${path}; ${providerHint}`,
          );
        }
        const overlayMatch = contents.match(environmentOverlay);
        if (overlayMatch) {
          throw new Error(
            `${application}: environment overlay reference ${overlayMatch[0]} in ${path}`,
          );
        }
      }
      await renderCommon(runner, application, chart, chartDirectory);
    }
  }

  if (repository.environment.features?.[platformChartFlag] === true) {
    await scanPlatformCharts(repository);
  }
  return { environment: repository.environment.name, applications };
}

async function scanPlatformCharts(repository: Repository): Promise<void> {
  const declaredGroups = Object.keys(
    repository.environment.providerOwnedCRDGroups ?? {},
  );
  for (const chart of await platformCharts(repository.root)) {
    await scanPlatformChart(chart, declaredGroups);
  }
}
