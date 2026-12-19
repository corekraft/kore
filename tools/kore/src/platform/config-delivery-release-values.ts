import { featureEnabled, type Environment } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";

const releaseName = "kore-config-delivery";

const composerFlag = "config-delivery-composer";

const environmentCatalog = [
  "local",
  "managed-example",
  "nonprod",
  "prod",
  "vps",
];

const hexObjectName = /^[0-9a-f]{7,40}$/;

const gitFatalExitCode = 128;

const unknownCommitOrPath = /invalid object name|does not exist in/;

export type RuntimeValue =
  "acmeDns01" | "suborgListeners" | "backupFacts" | "canaryProber";

const runtimeValueFixes: Record<RuntimeValue, string> = {
  acmeDns01:
    "It comes from the process environment: leave it out of the request and let kore platform up apply it, then rerun.",
  suborgListeners:
    "It comes from a suborg listener: leave it out of the request and let kore platform up apply it, then rerun.",
  backupFacts:
    "It comes from a backup fact: leave it out of the request and let kore platform up apply it, then rerun.",
  canaryProber:
    "It comes from the canary prober: leave it out of the request and let kore platform up apply it, then rerun.",
};

export interface ComposeReleaseValuesInput {
  root: string;
  environment: Pick<Environment, "name" | "features">;
  commit: string;
  runtimeValues: readonly RuntimeValue[];
}

function overlayPath(environment: string): string {
  return `infra/environments/${environment}/environment.yaml`;
}

function isUnknownCommitOrPath(
  error: unknown,
): error is CommandError & { result: { stderr: string } } {
  return (
    error instanceof CommandError &&
    error.result.code === gitFatalExitCode &&
    unknownCommitOrPath.test(error.result.stderr)
  );
}

async function showAtCommit(
  runner: Runner,
  root: string,
  commit: string,
  file: string,
): Promise<string> {
  try {
    const result = await runner.run("git", [
      "-C",
      root,
      "show",
      `${commit}:${file}`,
    ]);
    return result.stdout;
  } catch (error) {
    if (isUnknownCommitOrPath(error)) {
      throw new Error(
        `cannot read ${file} at commit ${commit} (git: ${error.result.stderr.trim()}); fetch the commit into this checkout, then rerun`,
      );
    }
    throw error;
  }
}

function parseOverlay(text: string, file: string, commit: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      `${file} at ${commit} is not JSON-compatible; write it in JSON syntax and commit it, then rerun`,
    );
  }
}

function valuesFilesOf(
  overlay: unknown,
  file: string,
  commit: string,
): string[] {
  const componentValues =
    typeof overlay === "object" && overlay !== null && !Array.isArray(overlay)
      ? (overlay as Record<string, unknown>).componentValues
      : undefined;
  if (componentValues === undefined) {
    return [];
  }
  const files =
    typeof componentValues === "object" &&
    componentValues !== null &&
    !Array.isArray(componentValues)
      ? (componentValues as Record<string, unknown>)[releaseName]
      : undefined;
  if (files === undefined) {
    return [];
  }
  const isPathList =
    Array.isArray(files) && files.every((path) => typeof path === "string");
  if (!isPathList) {
    throw new Error(
      `${file} at ${commit} must list the values of ${releaseName} as an array of file paths; fix it, commit it, then rerun`,
    );
  }
  return files as string[];
}

export async function composeConfigDeliveryReleaseValues(
  input: ComposeReleaseValuesInput,
  runner: Runner,
): Promise<string[] | undefined> {
  if (!featureEnabled(input.environment, composerFlag)) {
    return undefined;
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
  const refusals = input.runtimeValues.map(
    (value) =>
      `releaseValues of ${releaseName} cannot take "${value}": git does not hold it. ${runtimeValueFixes[value]}`,
  );
  if (refusals.length > 0) {
    throw new Error(refusals.join("\n"));
  }
  const file = overlayPath(environment);
  const overlay = parseOverlay(
    await showAtCommit(runner, input.root, input.commit, file),
    file,
    input.commit,
  );
  const texts: string[] = [];
  for (const path of valuesFilesOf(overlay, file, input.commit)) {
    texts.push(await showAtCommit(runner, input.root, input.commit, path));
  }
  return texts;
}
