import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../../src/config/index.js";

const run = promisify(execFile);

export interface EngineLoginClaim {
  database: string;
  ownerRole: string;
  flagOn: boolean;
}

export type RenderedDocument = Record<string, unknown>;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const at = (value: unknown, ...keys: string[]): unknown =>
  keys.reduce<unknown>(
    (item, key) => (isRecord(item) ? item[key] : undefined),
    value,
  );

export function managedRolesOf(
  documents: RenderedDocument[],
): Record<string, unknown>[] {
  return documents
    .filter((doc) => doc.kind === "Cluster")
    .flatMap((cluster) => {
      const roles = at(cluster, "spec", "managed", "roles");
      return Array.isArray(roles) ? roles.filter(isRecord) : [];
    });
}

const databaseRoutesSet = [
  "--set",
  "databaseRoutes=true",
  "--set-string",
  "platformDomain=kore.internal",
  "--set-string",
  "organizationId=platform",
  "--set-string",
  "gateway.name=kore-gateway",
  "--set-string",
  "gateway.namespace=kore-system",
];

interface InlineStep {
  name: string;
  template: string;
}

const inlineSteps = (composition: RenderedDocument): InlineStep[] => {
  const pipeline = at(composition, "spec", "pipeline");
  return (Array.isArray(pipeline) ? pipeline : []).flatMap((step) => {
    const name = at(step, "step");
    const template = at(step, "input", "inline", "template");
    return typeof name === "string" && typeof template === "string"
      ? [{ name, template }]
      : [];
  });
};

function documentsOf(output: string): RenderedDocument[] {
  const parsed = parseAllDocuments(output);
  const broken = parsed.find((doc) => doc.errors.length > 0);
  if (broken !== undefined) {
    throw new Error(
      `The rendered output is not valid YAML: ${broken.errors[0]?.message}. Read the template that renders it in infra/apis/postgresql.`,
    );
  }
  return parsed
    .map((doc): unknown => doc.toJS())
    .filter((doc): doc is RenderedDocument => isRecord(doc));
}

async function renderStep(
  step: InlineStep,
  claim: EngineLoginClaim,
): Promise<RenderedDocument[]> {
  const directory = await mkdtemp(join(tmpdir(), "kore-engine-login-"));
  try {
    await mkdir(join(directory, "templates"));
    await writeFile(
      join(directory, "Chart.yaml"),
      "apiVersion: v2\nname: composition\nversion: 0.0.0\n",
    );
    await writeFile(
      join(directory, "templates", "step.yaml"),
      `{{- with .Values }}\n${step.template}\n{{- end }}\n`,
    );
    const values = join(directory, "values.json");
    await writeFile(
      values,
      JSON.stringify({
        observed: {
          composite: {
            resource: {
              metadata: { name: claim.database, namespace: "kore-contract" },
              spec: {
                retentionPolicy: "Delete",
                compatibilityVersion: 17,
                storageSize: "5Gi",
                connectionSecretName: `${claim.database}-conn`,
              },
            },
          },
          resources: {},
        },
      }),
    );
    const { stdout } = await run("helm", [
      "template",
      "composition",
      directory,
      "--values",
      values,
    ]).catch((error: unknown) => {
      throw new Error(
        `helm could not render the ${step.name} step of the postgresql chart. Run the spec through mise, so helm is on the PATH, then read the helm error.`,
        { cause: error },
      );
    });
    return documentsOf(stdout);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function renderChart(
  claim: EngineLoginClaim,
  routes: boolean,
): Promise<RenderedDocument[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "kore-postgresql-api",
    join(root, "infra/apis/postgresql"),
    "--set",
    "databaseRoleSplit=true",
    "--set",
    `dynamicDdlCredential=${claim.flagOn}`,
    ...(routes ? databaseRoutesSet : []),
  ]).catch((error: unknown) => {
    throw new Error(
      "helm could not render the postgresql chart at infra/apis/postgresql. Run the spec through mise, so helm is on the PATH, then read the helm error.",
      { cause: error },
    );
  });
  const composition = documentsOf(stdout).find(
    (doc) => doc.kind === "Composition",
  );
  if (composition === undefined) {
    throw new Error(
      "The postgresql chart renders no Composition. Read infra/apis/postgresql/templates/composition.yaml.",
    );
  }
  const rendered = await Promise.all(
    inlineSteps(composition).map((step) => renderStep(step, claim)),
  );
  return rendered.flat();
}

const renders = new Map<string, Promise<RenderedDocument[]>>();

export function renderDocuments(
  claim: EngineLoginClaim,
  routes = false,
): Promise<RenderedDocument[]> {
  const key = JSON.stringify([claim, routes]);
  const cached = renders.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const rendered = renderChart(claim, routes);
  renders.set(key, rendered);
  return rendered;
}
