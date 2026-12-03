import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

function repositoryRoot(start: string): string {
  if (process.env.KORE_ROOT) {
    return resolve(process.env.KORE_ROOT);
  }
  let candidate = resolve(start);
  while (!existsSync(join(candidate, "infra/catalog/components.yaml"))) {
    const parent = dirname(candidate);
    if (parent === candidate) {
      throw new Error(
        "not inside a Kore repository (set KORE_ROOT to override)",
      );
    }
    candidate = parent;
  }
  return candidate;
}

function environmentsIn(root: string): string[] {
  const base = join(root, "infra/environments");
  return readdirSync(base, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        existsSync(join(base, entry.name, "environment.yaml")),
    )
    .map((entry) => entry.name)
    .sort();
}

export function isSet(value: string | undefined): boolean {
  return value !== undefined && value !== "";
}

export function liveEnvironment(start = process.cwd()): string {
  if (isSet(process.env.KORE_INTEGRATION_ENVIRONMENT)) {
    throw new Error(
      "KORE_INTEGRATION_ENVIRONMENT is retired; set KORE_LIVE_ENVIRONMENT instead (the live specs were renamed from integration specs)",
    );
  }
  const given = process.env.KORE_LIVE_ENVIRONMENT;
  const name = given === undefined || given === "" ? "local" : given;
  const valid = environmentsIn(repositoryRoot(start));
  if (!valid.includes(name)) {
    throw new Error(
      `KORE_LIVE_ENVIRONMENT="${name}" is not an environment of this repository; use one of: ${valid.join(", ")}, or unset it for local`,
    );
  }
  return name;
}
