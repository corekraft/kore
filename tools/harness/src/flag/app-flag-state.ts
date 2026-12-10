import type { FileSystem } from "../runtime/index.js";
import { FlagError } from "./overlay.js";

export interface FlagState {
  path: string;
  flags: Record<string, boolean>;
}

export function flagStatePath(environment: string, app: string): string {
  return `infra/environments/${environment}/flags/${app}.json`;
}

export async function readFlagState(
  fs: FileSystem,
  root: string,
  environment: string,
  app: string,
): Promise<FlagState> {
  const path = flagStatePath(environment, app);
  const text = await fs.readFile(`${root}/${path}`).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new FlagError(
        `${path} does not exist, so no app flag of ${app} is declared in ${environment}. The platform writes this file through a pull request the judge merges, so do not write it by hand. Ask the decider to add it in a pull request the judge merges, then rerun.`,
      );
    }
    throw error;
  });
  return parseFlagState(text, path);
}

function parseFlagState(text: string, path: string): FlagState {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new FlagError(
      `${path} is not JSON, so its flags cannot be read. The platform writes this file; restore it from git, then rerun.`,
    );
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new FlagError(
      `${path} is not a JSON object, so its flags cannot be read. The platform writes this file; restore it from git, then rerun.`,
    );
  }
  const object = value as Record<string, unknown>;
  const extra = Object.keys(object).find((key) => key !== "flags");
  if (extra !== undefined) {
    throw new FlagError(
      `${path} has the key ${extra}; the only key it may hold is flags. The platform writes this file; restore it from git, then rerun.`,
    );
  }
  if (!("flags" in object)) {
    throw new FlagError(
      `${path} has no flags key, so its flags cannot be read. The platform writes this file; restore it from git, then rerun.`,
    );
  }
  const flags: unknown = object["flags"];
  if (typeof flags !== "object" || flags === null || Array.isArray(flags)) {
    throw new FlagError(
      `${path} has flags that is not an object of flag name to true or false. The platform writes this file; restore it from git, then rerun.`,
    );
  }
  for (const [name, state] of Object.entries(flags)) {
    if (typeof state !== "boolean") {
      throw new FlagError(
        `${path} sets ${name} to ${JSON.stringify(state)}; a flag is true or false. The platform writes this file; restore it from git, then rerun.`,
      );
    }
  }
  return { path, flags: flags as Record<string, boolean> };
}

export function renderFlagState(flags: Record<string, boolean>): string {
  return `${JSON.stringify({ flags }, null, 2)}\n`;
}
