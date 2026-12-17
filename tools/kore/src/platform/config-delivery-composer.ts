import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Runner } from "../runtime/index.js";

export const configDeliveryComposerFlag = "config-delivery-composer";

const chartDirectory = "kore-config-delivery";

export interface ComposeInput {
  root: string;
  environment: string;
  commit: string;
  featureOn: boolean;
}

export interface ComposedFile {
  relativePath: string;
  text: string;
}

function overlayPath(environment: string): string {
  return `infra/environments/${environment}/environment.yaml`;
}

function sortedFeatures(
  features: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(features).sort(([a], [b]) => a.localeCompare(b)),
  );
}

function parseOverlay(
  text: string,
  file: string,
  commit: string,
): Record<string, unknown> {
  try {
    return JSON.parse(text) as Record<string, unknown>;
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
  if (!input.featureOn) {
    return undefined;
  }
  const file = overlayPath(input.environment);
  let shown: string;
  try {
    const result = await runner.run("git", [
      "-C",
      input.root,
      "show",
      `${input.commit}:${file}`,
    ]);
    shown = result.stdout;
  } catch {
    throw new Error(
      `cannot read ${file} at commit ${input.commit}; fetch the commit into this checkout, then rerun`,
    );
  }
  const overlay = parseOverlay(shown, file, input.commit);
  const features = (overlay.features ?? {}) as Record<string, unknown>;
  return {
    relativePath: join(chartDirectory, "features.json"),
    text: `${JSON.stringify({ features: sortedFeatures(features) }, null, 2)}\n`,
  };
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
