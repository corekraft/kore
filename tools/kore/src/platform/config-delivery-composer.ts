import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  featureEnabled,
  renderSkipsFlagOffFlag,
  type Environment,
} from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";

const chartDirectory = "kore-config-delivery";

export const environmentCatalog = [
  "local",
  "managed-example",
  "nonprod",
  "prod",
  "vps",
];

export const hexObjectName = /^[0-9a-f]{7,40}$/;

export const gitFatalExitCode = 128;

export const unknownCommitOrPath = /invalid object name|does not exist in/;

export interface ComposeInput {
  root: string;
  environment: Pick<Environment, "name" | "features">;
  commit: string;
}

export interface ComposedFile {
  relativePath: string;
  text: string;
}

export function overlayPath(environment: string): string {
  return `infra/environments/${environment}/environment.yaml`;
}

function sortedFeatures(
  features: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(features).sort(([a], [b]) => a.localeCompare(b)),
  );
}

export function parseOverlay(
  text: string,
  file: string,
  commit: string,
): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      `${file} at ${commit} is not JSON-compatible; write it in JSON syntax and commit it, then rerun`,
    );
  }
}

export async function composeConfigDeliveryFeatures(
  input: ComposeInput,
  runner: Runner,
): Promise<ComposedFile | undefined> {
  if (!featureEnabled(input.environment, "config-delivery-composer")) {
    return undefined;
  }
  if (!featureEnabled(input.environment, renderSkipsFlagOffFlag)) {
    throw new Error(
      `${renderSkipsFlagOffFlag} is off in ${input.environment.name}; turn it on by running "harness flag activate ${renderSkipsFlagOffFlag} --environment ${input.environment.name}" after a live-run or owner-waiver outcome is recorded for it (see "harness outcome record --help"). Activate sets features."${renderSkipsFlagOffFlag}" in infra/environments/${input.environment.name}/environment.yaml. Then rerun.`,
    );
  }
  if (!hexObjectName.test(input.commit)) {
    throw new Error(
      `commit "${input.commit}" is not a hex object name; pass 7 to 40 lowercase hex digits, the name of a commit, then rerun`,
    );
  }
  const environment = input.environment.name;
  if (!environmentCatalog.includes(environment)) {
    throw new Error(
      `environment "${environment}" is not in the catalog; use one of ${environmentCatalog.join(", ")}`,
    );
  }
  const file = overlayPath(environment);
  let shown: string;
  try {
    const result = await runner.run("git", [
      "-C",
      input.root,
      "show",
      `${input.commit}:${file}`,
    ]);
    shown = result.stdout;
  } catch (error) {
    if (isUnknownCommitOrPath(error)) {
      throw new Error(
        `cannot read ${file} at commit ${input.commit} (git: ${error.result.stderr.trim()}); fetch the commit into this checkout, then rerun`,
      );
    }
    throw error;
  }
  const overlay = parseOverlay(shown, file, input.commit);
  return {
    relativePath: join(chartDirectory, "features.json"),
    text: `${JSON.stringify({ features: sortedFeatures(featuresOf(overlay, file, input.commit)) }, null, 2)}\n`,
  };
}

export function isUnknownCommitOrPath(
  error: unknown,
): error is CommandError & { result: { stderr: string } } {
  return (
    error instanceof CommandError &&
    error.result.code === gitFatalExitCode &&
    unknownCommitOrPath.test(error.result.stderr)
  );
}

function featuresOf(
  overlay: unknown,
  file: string,
  commit: string,
): Record<string, boolean> {
  const features =
    typeof overlay === "object" && overlay !== null && !Array.isArray(overlay)
      ? (overlay as Record<string, unknown>).features
      : undefined;
  const isFeatureMap =
    typeof features === "object" &&
    features !== null &&
    !Array.isArray(features) &&
    Object.values(features).every((value) => typeof value === "boolean");
  if (!isFeatureMap) {
    throw new Error(
      `${file} at ${commit} must be a JSON object whose "features" is an object of boolean values; fix it, commit it, then rerun`,
    );
  }
  return features as Record<string, boolean>;
}

export async function writeComposedFile(
  directory: string,
  file: ComposedFile,
): Promise<string> {
  const target = join(directory, file.relativePath);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, file.text);
  return target;
}
