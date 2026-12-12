import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Repository } from "../../src/config/index.js";
import { platformRender } from "../../src/platform/index.js";
import { CommandError, type Runner } from "../../src/runtime/index.js";

export const baselineComponent = "kore-platform-dns";
export const baselineEnvironments = [
  "local",
  "vps",
  "managed-example",
] as const;
export const COMMIT_PLACEHOLDER = "<checkout-commit>";

export function baselineHash(rendered: string, commit: string): string {
  const normalised = rendered.split(commit).join(COMMIT_PLACEHOLDER);
  return createHash("sha256").update(normalised).digest("hex");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function renderBaselineHash(
  repository: Repository,
  runner: Runner,
  commit: string,
  directory: string,
): Promise<string> {
  const environment = repository.environment.name;
  const component = repository.catalog.components.find(
    ({ name }) => name === baselineComponent,
  );
  if (component === undefined) {
    throw new Error(
      `the baseline renders only ${baselineComponent}, and ${environment} has no ${baselineComponent} component: give ${environment} that component, or leave ${environment} out of the baseline`,
    );
  }
  try {
    await platformRender(
      {
        ...repository,
        catalog: {
          ...repository.catalog,
          components: [{ ...component, dependencies: [] }],
        },
      },
      runner,
      directory,
      { offline: true },
    );
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    throw new Error(
      `the ${baselineComponent} render for ${environment} failed: ${errorMessage(error)}. Fix the cause it names, then rerun the baseline.`,
    );
  }
  const rendered = await readFile(
    join(directory, `${baselineComponent}.yaml`),
    "utf8",
  );
  return baselineHash(rendered, commit);
}
