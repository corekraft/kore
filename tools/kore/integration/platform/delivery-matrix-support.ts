import { execFile } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  findRoot,
  loadRepository,
  platformArgocdDeliveryFlag,
  type Component,
  type Repository,
} from "../../src/config/index.js";
import { withFlags } from "../platform-config-delivery-project-support.js";
import {
  renderedResources,
  resourcesOf,
  type Resource,
} from "../platform-config-delivery-resources-support.js";

const run = promisify(execFile);

export const proofFlags = [
  "platform-dns",
  "platform-shared-gateway",
  "platform-hostname-ownership",
  "platform-portal",
  "database-routes",
] as const;

export interface FlagSet {
  label: string;
  base: "local" | "off";
  flags: readonly string[];
}

export const flagSets: readonly FlagSet[] = [
  { label: "every flag off", base: "off", flags: [] },
  { label: "local as it is", base: "local", flags: [] },
  ...proofFlags.map((flag): FlagSet => ({
    label: `${flag} on`,
    base: "local",
    flags: [flag],
  })),
  { label: "all proof flags together", base: "local", flags: proofFlags },
];

export async function repositoryFor(set: FlagSet): Promise<Repository> {
  const base =
    set.base === "off" ? await withFlags(false) : await loadRepository("local");
  return {
    ...base,
    environment: {
      ...base.environment,
      features: {
        ...base.environment.features,
        [platformArgocdDeliveryFlag]: true,
        ...Object.fromEntries(set.flags.map((flag) => [flag, true])),
      },
    },
  };
}

export function componentOf(repository: Repository, name: string): Component {
  const component = repository.catalog.components.find((c) => c.name === name);
  if (component === undefined) {
    throw new Error(`${name} is not in the component catalog`);
  }
  return component;
}

export interface DeliveredApplication {
  name: string;
  values: unknown;
  parameters: Record<string, string>;
}

export function deliveredApplications(docs: string[]): DeliveredApplication[] {
  return docs
    .filter((doc) => /^kind: Application$/m.test(doc))
    .map((doc) => {
      const values = /^ {6}valuesObject: (.+)$/m.exec(doc)?.[1];
      return {
        name: /^ {2}name: (.+)$/m.exec(doc)![1]!,
        values: values === undefined ? {} : JSON.parse(values),
        parameters: Object.fromEntries(
          [...doc.matchAll(/- name: "(.+)"\n\s+value: "(.*)"/g)].map((m) => [
            m[1]!,
            m[2]!,
          ]),
        ),
      };
    });
}

export interface Delivered {
  resources: Resource[];
  text: string;
}

export async function renderDelivered(
  repository: Repository,
  application: DeliveredApplication,
): Promise<Delivered> {
  const component = componentOf(repository, application.name);
  if (!component.chart) {
    return {
      resources: await renderedResources(repository, application.name),
      text: "",
    };
  }
  const file = join(
    await mkdtemp(join(tmpdir(), "kore-delivery-matrix-")),
    "values.json",
  );
  await writeFile(file, JSON.stringify(application.values));
  const { stdout } = await run("helm", [
    "template",
    application.name,
    join(await findRoot(), component.chart),
    "--namespace",
    component.namespace,
    "--values",
    file,
    ...Object.entries(application.parameters).flatMap(([key, value]) => [
      "--set",
      `${key}=${value}`,
    ]),
  ]);
  return { resources: resourcesOf(stdout), text: stdout };
}

export function message(error: unknown): string {
  const stderr = (error as { stderr?: unknown }).stderr;
  let text = error instanceof Error ? error.message : String(error);
  if (typeof stderr === "string" && stderr.trim() !== "") {
    text = stderr;
  }
  return text.trim().replaceAll(/\s*\n\s*/g, " ");
}
