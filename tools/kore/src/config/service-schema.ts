import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
import { serviceSecretsFieldOn } from "./service-env-secrets.js";
import type { SchemaNode } from "./schema-subset.js";

export const serviceChartPath = "infra/charts/platform-apis";
export const serviceXrdTemplate = "templates/service-xrd.yaml";
export const serviceReleaseSchemaPath =
  "infra/catalog/schemas/service-release.schema.json";

export interface ServiceSchemaInput {
  root: string;
  runner: Runner;
  yqVersion: string;
  helmVersion: string;
  sloFieldOn?: boolean | undefined;
  features?: Record<string, boolean> | undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isSchemaNode = (value: unknown): value is SchemaNode => isRecord(value);

const isEnoent = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

export async function serviceReleaseSchema(root: string): Promise<SchemaNode> {
  const schema: unknown = JSON.parse(
    await readFile(join(root, serviceReleaseSchemaPath), "utf8"),
  );
  if (!isSchemaNode(schema)) {
    throw new Error(`${serviceReleaseSchemaPath} must hold a JSON object`);
  }
  return schema;
}

async function renderServiceXrd(input: ServiceSchemaInput): Promise<string> {
  const { root, runner, helmVersion, sloFieldOn, features } = input;
  try {
    const { stdout } = await runner.run(
      "helm",
      [
        "template",
        "platform-apis",
        join(root, serviceChartPath),
        "--show-only",
        serviceXrdTemplate,
        "--skip-schema-validation",
        "--set",
        `features.service-slo-field=${sloFieldOn === true}`,
        "--set",
        `features.service-secrets-field=${serviceSecretsFieldOn(features)}`,
      ],
      { capture: true, cwd: root },
    );
    return stdout;
  } catch (error) {
    if (isEnoent(error)) {
      throw new Error(
        `kore validate renders the Service schema from ${serviceChartPath} with helm while service-slo-field is on, and helm is not installed: install helm ${helmVersion} with mise (mise install helm@${helmVersion}), then rerun`,
      );
    }
    throw error;
  }
}

export async function serviceSpecSchema(
  input: ServiceSchemaInput,
): Promise<SchemaNode> {
  const { root, runner, yqVersion } = input;
  const xrd = await renderServiceXrd(input);
  let text: string;
  try {
    ({ stdout: text } = await runner.run(
      "yq",
      [
        "--output-format=json",
        '.spec.versions[] | select(.name == "v1alpha1") | .schema.openAPIV3Schema.properties.spec',
      ],
      { capture: true, cwd: root, input: xrd },
    ));
  } catch (error) {
    if (isEnoent(error)) {
      throw new Error(
        `kore validate reads the Service schema from ${serviceChartPath} with yq, and yq is not installed: install yq ${yqVersion} with mise (mise install yq@${yqVersion}), then rerun`,
      );
    }
    throw error;
  }
  const spec: unknown = JSON.parse(text);
  if (!isSchemaNode(spec)) {
    throw new Error(
      `${serviceChartPath}/${serviceXrdTemplate} has no v1alpha1 spec schema; the Service XRD must keep its v1alpha1 version`,
    );
  }
  return spec;
}
