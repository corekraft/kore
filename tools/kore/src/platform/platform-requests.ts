import {
  type Amount,
  type Component,
  cpuMillis,
  memoryMiB,
  type PlatformRequests,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  envOption,
  helmEnv,
  helmTemplateArgs,
  withAbsoluteChart,
} from "./helm.js";
import { helmValuesInput } from "./helm-values-input.js";

type Json = Record<string, unknown>;

export type RenderComponent = (component: Component) => Promise<unknown[]>;

const obj = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Json)
    : {};

const list = (value: unknown): Json[] =>
  Array.isArray(value) ? value.map(obj) : [];

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const count = (value: unknown, fallback: number): number =>
  typeof value === "number" ? value : fallback;

function podsOf(
  manifest: Json,
  nodes: number,
): { pods: number; spec: Json } | undefined {
  const spec = obj(manifest["spec"]);
  const template = obj(obj(spec["template"])["spec"]);
  switch (manifest["kind"]) {
    case "Deployment":
    case "StatefulSet":
      return { pods: count(spec["replicas"], 1), spec: template };
    case "DaemonSet":
      return { pods: nodes, spec: template };
    case "Job":
      return { pods: count(spec["parallelism"], 1), spec: template };
    case "CronJob": {
      const job = obj(obj(spec["jobTemplate"])["spec"]);
      return {
        pods: count(job["parallelism"], 1),
        spec: obj(obj(job["template"])["spec"]),
      };
    }
    case "Pod":
      return { pods: 1, spec };
    default:
      return undefined;
  }
}

function quantity(
  value: unknown,
  label: "cpu" | "memory",
  read: (quantityText: string) => number | undefined,
  where: string,
  missing: string[],
): number {
  const written = text(value);
  if (written === undefined) {
    missing.push(`${where} declares no ${label} request`);
    return 0;
  }
  const amount = read(written);
  if (amount === undefined) {
    missing.push(
      `${where} declares an unreadable ${label} request "${written}"`,
    );
    return 0;
  }
  return amount;
}

function sumContainers(
  containers: Json[],
  owner: string,
  missing: string[],
): Amount {
  const total: Amount = { cpuMillis: 0, memoryMiB: 0 };
  for (const container of containers) {
    const where = `${owner} container ${text(container["name"]) ?? "unnamed"}`;
    const requests = obj(obj(container["resources"])["requests"]);
    total.cpuMillis += quantity(
      requests["cpu"],
      "cpu",
      cpuMillis,
      where,
      missing,
    );
    total.memoryMiB += quantity(
      requests["memory"],
      "memory",
      memoryMiB,
      where,
      missing,
    );
  }
  return total;
}

function onePodRequests(spec: Json, owner: string, missing: string[]): Amount {
  const initContainers = list(spec["initContainers"]);
  const sidecars = initContainers.filter(
    (c) => c["restartPolicy"] === "Always",
  );
  const regularInit = initContainers.filter(
    (c) => c["restartPolicy"] !== "Always",
  );
  const running = sumContainers(
    [...list(spec["containers"]), ...sidecars],
    owner,
    missing,
  );
  const init = regularInit.map((c) => sumContainers([c], owner, missing));
  return {
    cpuMillis: Math.max(running.cpuMillis, ...init.map((a) => a.cpuMillis)),
    memoryMiB: Math.max(running.memoryMiB, ...init.map((a) => a.memoryMiB)),
  };
}

export function podRequests(
  manifests: readonly unknown[],
  nodes: number,
): PlatformRequests {
  const total: Amount = { cpuMillis: 0, memoryMiB: 0 };
  const missing: string[] = [];
  for (const raw of manifests) {
    const manifest = obj(raw);
    const pods = podsOf(manifest, nodes);
    if (pods === undefined) {
      continue;
    }
    const owner = `${text(manifest["kind"])}/${text(obj(manifest["metadata"])["name"]) ?? "unnamed"}`;
    const each = onePodRequests(pods.spec, owner, missing);
    total.cpuMillis += pods.pods * each.cpuMillis;
    total.memoryMiB += pods.pods * each.memoryMiB;
  }
  return { requests: total, missing };
}

export async function platformRequests(
  components: readonly Component[],
  nodes: number,
  render: RenderComponent,
): Promise<PlatformRequests> {
  const unread = components
    .filter((component) => component.kind === "manifest")
    .map(
      (component) =>
        `${component.name} is a manifest the platform cannot render offline, so its pod requests are not read`,
    );
  const charts = components.filter(
    (component) => component.kind !== "manifest",
  );
  const rendered = await Promise.all(charts.map((chart) => render(chart)));
  const summed = podRequests(rendered.flat(), nodes);
  return { requests: summed.requests, missing: [...unread, ...summed.missing] };
}

export function helmRenderer(
  repository: Repository,
  runner: Runner,
): RenderComponent {
  return async (component) => {
    const input = helmValuesInput(repository, component);
    const rendered = await runner.run(
      "helm",
      withAbsoluteChart(
        repository,
        component,
        helmTemplateArgs(repository, component),
      ),
      {
        capture: true,
        cwd: repository.root,
        ...envOption(helmEnv(repository, component)),
        ...(input === undefined ? {} : { input }),
      },
    );
    const converted = await runner.run("yq", ["-o=json", "-I=0", "."], {
      capture: true,
      input: rendered.stdout,
    });
    return converted.stdout
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => JSON.parse(line) as unknown);
  };
}
