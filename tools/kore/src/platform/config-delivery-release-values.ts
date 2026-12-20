import {
  featureEnabled,
  renderSkipsFlagOffFlag,
  type Environment,
} from "../config/index.js";
import { type Runner } from "../runtime/index.js";
import {
  environmentCatalog,
  hexObjectName,
  isUnknownCommitOrPath,
  overlayPath,
  parseOverlay,
} from "./config-delivery-composer.js";

const releaseName = "kore-config-delivery";

const composerFlag = "config-delivery-composer";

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

async function showAtCommit(
  runner: Runner,
  root: string,
  commit: string,
  file: string,
  refusal: (stderr: string) => string,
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
      throw new Error(refusal(error.result.stderr.trim()));
    }
    throw error;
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
  const environment = input.environment.name;
  if (!featureEnabled(input.environment, renderSkipsFlagOffFlag)) {
    throw new Error(
      `${renderSkipsFlagOffFlag} is off in ${environment}; turn it on by running "harness flag activate ${renderSkipsFlagOffFlag} --environment ${environment}" after a live-run or owner-waiver outcome is recorded for it (see "harness outcome record --help"). Activate sets features."${renderSkipsFlagOffFlag}" in infra/environments/${environment}/environment.yaml. Then rerun.`,
    );
  }
  if (!hexObjectName.test(input.commit)) {
    throw new Error(
      `commit "${input.commit}" is not a hex object name; pass 7 to 40 lowercase hex digits, the name of a commit, then rerun`,
    );
  }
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
    await showAtCommit(
      runner,
      input.root,
      input.commit,
      file,
      (stderr) =>
        `cannot read ${file} at commit ${input.commit} (git: ${stderr}); fetch the commit into this checkout, then rerun`,
    ),
    file,
    input.commit,
  );
  const texts: string[] = [];
  for (const path of valuesFilesOf(overlay, file, input.commit)) {
    texts.push(
      await showAtCommit(runner, input.root, input.commit, path, (stderr) =>
        [
          `${path} is listed for ${releaseName} in ${file} but is not in commit ${input.commit} (git: ${stderr})`,
          `commit ${path}, then rerun`,
        ].join("; "),
      ),
    );
  }
  return texts;
}
