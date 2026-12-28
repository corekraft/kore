import { execFileSync } from "node:child_process";
import { parseAllDocuments } from "yaml";
import { loadRepository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

export const component = "kore-signin-test-user";
export const flag = "signin-test-user-proof";
export const marker = '"signedIn":true';
export const timeout = 120_000;

export type Doc = Record<string, unknown>;

export function cleanGitEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !entry[0].startsWith("GIT_"),
    ),
  );
}

const renders = new Map<string, Promise<string>>();

export function renderSignin(overrides: string[] = []): Promise<string> {
  const key = overrides.join(" ");
  const cached = renders.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const rendered = renderWith(overrides);
  renders.set(key, rendered);
  return rendered;
}

export async function renderRefusal(overrides: string[]): Promise<string> {
  try {
    await renderWith(overrides);
  } catch (error) {
    return String((error as { stderr?: unknown }).stderr ?? error);
  }
  throw new Error(
    `the chart rendered with ${overrides.join(" ")}, but a refusal was expected`,
  );
}

async function renderWith(overrides: string[]): Promise<string> {
  const repository = await loadRepository("local");
  repository.environment.features = {
    ...repository.environment.features,
    [flag]: true,
  };
  const found = repository.catalog.components.find(
    (candidate) => candidate.name === component,
  );
  if (found === undefined) {
    throw new Error(
      `no component named ${component} in the catalog: add it to infra/catalog/components.yaml with featureFlag ${flag}`,
    );
  }
  return execFileSync(
    "helm",
    [
      ...withAbsoluteChart(
        repository,
        found,
        helmTemplateArgs(repository, found),
      ),
      ...overrides,
    ],
    { cwd: repository.root, encoding: "utf8" },
  );
}

export function documentsOf(rendered: string): Doc[] {
  return parseAllDocuments(rendered)
    .map((document) => document.toJS())
    .filter(
      (document): document is Doc =>
        typeof document === "object" && document !== null,
    );
}

function metadataOf(document: Doc): Doc | undefined {
  return document.metadata as Doc | undefined;
}

export function documentOf(rendered: string, kind: string, name: string): Doc {
  const found = documentsOf(rendered).filter(
    (document) => document.kind === kind && metadataOf(document)?.name === name,
  );
  const [only] = found;
  if (found.length !== 1 || only === undefined) {
    throw new Error(
      `expected one ${kind} named ${name} in the rendered chart, found ${found.length}: the flag must be on for this spec`,
    );
  }
  return only;
}

export function documentsOfKind(rendered: string, kind: string): Doc[] {
  return documentsOf(rendered).filter((document) => document.kind === kind);
}

export function checkScriptOf(rendered: string): string {
  const script = (
    documentOf(rendered, "ConfigMap", "signin-check-user").data as
      Doc | undefined
  )?.["check.sh"];
  if (typeof script !== "string") {
    throw new Error(
      "the rendered ConfigMap signin-check-user has no check.sh: the flag must be on for this spec",
    );
  }
  return script;
}

export function waveOf(document: Doc): number {
  const annotations = metadataOf(document)?.annotations as Doc | undefined;
  return Number(annotations?.["argocd.argoproj.io/sync-wave"]);
}
