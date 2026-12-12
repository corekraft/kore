import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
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
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export async function serviceReleaseSchema(root: string): Promise<SchemaNode> {
  return JSON.parse(
    await readFile(join(root, serviceReleaseSchemaPath), "utf8"),
  ) as SchemaNode;
}

async function renderServiceXrd(input: ServiceSchemaInput): Promise<string> {
  const { root, runner, helmVersion, sloFieldOn } = input;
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
      ],
      { capture: true, cwd: root },
    );
    return stdout;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(
        `kore validate renders the Service schema from ${serviceChartPath} with helm, and helm is not installed: install helm ${helmVersion} with mise (mise install helm@${helmVersion}), then rerun`,
      );
    }
    throw error;
  }
}

export async function serviceSpecSchema(
  input: ServiceSchemaInput,
): Promise<SchemaNode> {
  const { root, runner, yqVersion } = input;
  const rendered = await renderServiceXrd(input);
  let text: string;
  try {
    ({ stdout: text } = await runner.run(
      "yq",
      [
        "--output-format=json",
        '.spec.versions[] | select(.name == "v1alpha1") | .schema.openAPIV3Schema.properties.spec',
      ],
      { capture: true, cwd: root, input: rendered },
    ));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(
        `kore validate reads the Service schema that helm renders from ${serviceChartPath} with yq, and yq is not installed: install yq ${yqVersion} with mise (mise install yq@${yqVersion}), then rerun`,
      );
    }
    throw error;
  }
  const spec: unknown = JSON.parse(text);
  if (!isRecord(spec)) {
    throw new Error(
      `${serviceChartPath}/${serviceXrdTemplate} has no v1alpha1 spec schema; the Service XRD must keep its v1alpha1 version`,
    );
  }
  return spec as SchemaNode;
}
