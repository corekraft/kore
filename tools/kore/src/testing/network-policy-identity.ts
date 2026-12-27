import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadYaml } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { SERVICE, grantOf } from "./network-policy-proof.js";
import type { Json, Names } from "./network-policy-proof.js";

const missingPackage =
  "Cannot render the identity rule of a network policy proof: the package yaml is not installed. Run npm ci in tools/kore, then run the command again.";
const CHART = "infra/charts/platform-apis";
const COMPOSITION = "service-local";
const GRANT_STEP = "compose-grant-policies";
const NO_IDENTITY_RANGE = "10.42.0.0/16";
const FLAGS = [
  "--set",
  "features.suborg-tenancy=true",
  "--set",
  "features.platform-shared-gateway=false",
  "--set",
  "features.suborg-network-policy=true",
  "--set",
  "features.suborg-identity-rule=true",
  "--set-string",
  "platformDomain=kore.internal",
  "--set-string",
  "suborgNetwork.serviceCidr=10.96.0.0/12",
  "--set-string",
  `suborgNetwork.unenrolledCallers[0]=${NO_IDENTITY_RANGE}`,
];

export function documentsOf(rendered: string): string[] {
  return rendered
    .split(/^---$/m)
    .map((document) => document.trim())
    .filter((document) => document !== "");
}

function hasLine(document: string, line: string): boolean {
  return document.split("\n").includes(line);
}

export function compositionOf(rendered: string, name: string): string {
  const found = documentsOf(rendered).find((document) =>
    hasLine(document, `  name: ${name}`),
  );
  if (found === undefined) {
    throw new Error(
      `The chart renders no Composition named ${name}. Run \`helm template ${CHART}\` and check the Composition names.`,
    );
  }
  return found;
}

export function stepTemplateOf(composition: string, step: string): string {
  const lines = composition.split("\n");
  const start = lines.findIndex((line) => line === `    - step: ${step}`);
  if (start === -1) {
    throw new Error(
      `The Composition has no ${step} step. Check the pipeline of the ${COMPOSITION} Composition in ${CHART}.`,
    );
  }
  const key = lines.findIndex(
    (line, index) => index > start && /^ +template: \|$/.test(line),
  );
  if (key === -1) {
    throw new Error(
      `The ${step} step has no inline template. Check the step in ${CHART}.`,
    );
  }
  const keyIndent = lines[key]!.search(/\S/);
  const body: string[] = [];
  for (const line of lines.slice(key + 1)) {
    if (line !== "" && line.search(/\S/) <= keyIndent) {
      break;
    }
    body.push(line);
  }
  const indent = body.find((line) => line !== "")!.search(/\S/);
  return body.map((line) => line.slice(indent)).join("\n");
}

export function documentNamed(
  rendered: string,
  kind: string,
  name: string,
): string {
  const found = documentsOf(rendered).find(
    (document) =>
      hasLine(document, `kind: ${kind}`) &&
      hasLine(document, `  name: ${name}`),
  );
  if (found === undefined) {
    throw new Error(
      `The grant step renders no ${kind} named ${name}. Check the ${GRANT_STEP} step in ${CHART}.`,
    );
  }
  return found;
}

async function helmTemplate(runner: Runner, args: string[]): Promise<string> {
  const result = await runner.run("helm", ["template", ...args], {
    capture: true,
  });
  return result.stdout;
}

export async function renderIdentityRule(
  runner: Runner,
  root: string,
  names: Names,
): Promise<Json> {
  const { parse } = await loadYaml(missingPackage);
  const chart = join(root, CHART);
  const composition = compositionOf(
    await helmTemplate(runner, ["kore-platform-apis", chart, ...FLAGS]),
    COMPOSITION,
  );
  const step = stepTemplateOf(composition, GRANT_STEP);
  const directory = await mkdtemp(join(tmpdir(), "kore-netpol-identity-"));
  try {
    await mkdir(join(directory, "templates"));
    await writeFile(
      join(directory, "Chart.yaml"),
      "apiVersion: v2\nname: composition\nversion: 0.0.0\n",
    );
    await writeFile(
      join(directory, "templates", "step.yaml"),
      `{{- with .Values }}\n${step}\n{{- end }}\n`,
    );
    const values = join(directory, "values.json");
    await writeFile(
      values,
      JSON.stringify({
        observed: {
          composite: {
            resource: {
              metadata: { name: SERVICE },
              spec: { organization: names.target, allowFrom: [grantOf(names)] },
            },
          },
        },
      }),
    );
    const rule = documentNamed(
      await helmTemplate(runner, [
        "composition",
        directory,
        "--values",
        values,
      ]),
      "AuthorizationPolicy",
      `${SERVICE}--grants`,
    );
    return parse(rule) as Json;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
