import { committedEnvironment } from "./provider.js";
import type { FlagEntry, FlagKind, FlagManifest, Repository } from "./types.js";

export const flagManifestPath = "infra/catalog/flags.yaml";

const flagName = /^[a-z][a-z0-9-]*$/;
const environmentName = /^[a-z0-9-]+$/;
const kinds = new Set<FlagKind>(["feature", "environment", "harness"]);

export function flagEntry(
  manifest: FlagManifest,
  name: string,
): FlagEntry | undefined {
  return manifest.flags.find((entry) => entry.name === name);
}

export function requiredFlags(manifest: FlagManifest, name: string): string[] {
  const requires = flagEntry(manifest, name)?.requires;
  return Array.isArray(requires) ? requires : [];
}

export function neverRetires(manifest: FlagManifest, name: string): boolean {
  return flagEntry(manifest, name)?.neverRetire === true;
}

export function appliedFlags(
  manifest: FlagManifest,
  environment: string,
): string[] {
  return manifest.flags
    .filter(
      (entry) =>
        !entry.pending &&
        entry.applies.includes(environment) &&
        !entry.notApplicable?.includes(environment),
    )
    .map((entry) => entry.name);
}

function requiresErrors(entry: FlagEntry, declared: Set<string>): string[] {
  const requires: unknown = entry.requires;
  if (
    !Array.isArray(requires) ||
    !requires.every((name) => typeof name === "string")
  ) {
    return [
      `flag ${entry.name} requires must be a list of flag names (ADR 0148)`,
    ];
  }
  return requires.flatMap((needed: string) => {
    if (needed === entry.name) {
      return [
        `flag ${entry.name} requires itself; a flag cannot be its own prerequisite (ADR 0148)`,
      ];
    }
    if (!declared.has(needed)) {
      return [
        `flag ${entry.name} requires ${needed}, which has no entry in ${flagManifestPath}; declare ${needed} in the manifest or drop it from the requires of ${entry.name} (ADR 0148)`,
      ];
    }
    return [];
  });
}

function requiresAnyErrors(entry: FlagEntry, declared: Set<string>): string[] {
  const requiresAny: unknown = entry.requiresAny;
  if (
    !Array.isArray(requiresAny) ||
    !requiresAny.every((name) => typeof name === "string")
  ) {
    return [`flag ${entry.name} requiresAny must be a list of flag names`];
  }
  return requiresAny.flatMap((needed: string) =>
    declared.has(needed)
      ? []
      : [
          `flag ${entry.name} lists ${needed} in requiresAny, which has no entry in ${flagManifestPath}; declare ${needed} in the manifest or drop it from the requiresAny of ${entry.name}`,
        ],
  );
}

export function notApplicableReason(
  manifest: FlagManifest,
  name: string,
  environment: string,
): string | undefined {
  const entry = flagEntry(manifest, name);
  return entry?.notApplicable?.includes(environment) ? entry.reason : undefined;
}

function notApplicableErrors(entry: FlagEntry): string[] {
  if (entry.notApplicable === undefined) {
    return [];
  }
  const envs = entry.notApplicable;
  if (
    !Array.isArray(envs) ||
    !envs.every((env) => typeof env === "string" && environmentName.test(env))
  ) {
    return [
      `flag ${entry.name} notApplicable must list environment names of lowercase letters, digits and hyphens (ADR 0148)`,
    ];
  }
  const applies = Array.isArray(entry.applies) ? entry.applies : [];
  const notListed = envs
    .filter((env) => !applies.includes(env))
    .map(
      (env) =>
        `flag ${entry.name} is marked not applicable to ${env} but its applies does not list ${env}; mark only an environment it applies to (ADR 0148)`,
    );
  const reasonIsLine =
    typeof entry.reason === "string" &&
    entry.reason.trim() !== "" &&
    !entry.reason.includes("\n");
  const reasonless = reasonIsLine
    ? []
    : envs.map(
        (env) =>
          `flag ${entry.name} is not applicable to ${env} and needs a one-line reason in ${flagManifestPath} (ADR 0148)`,
      );
  return [...notListed, ...reasonless];
}

function appliesIn(entry: FlagEntry, environment: string): boolean {
  const applies = Array.isArray(entry.applies) ? entry.applies : [];
  const notApplicable = Array.isArray(entry.notApplicable)
    ? entry.notApplicable
    : [];
  return applies.includes(environment) && !notApplicable.includes(environment);
}

function deadEdgeErrors(manifest: FlagManifest): string[] {
  return manifest.flags.flatMap((entry) => {
    if (!Array.isArray(entry.requires) || !Array.isArray(entry.applies)) {
      return [];
    }
    const requires: string[] = entry.requires;
    return entry.applies
      .filter((env) => appliesIn(entry, env))
      .flatMap((env) =>
        requires.flatMap((needed) => {
          const required = flagEntry(manifest, needed);
          if (!required || appliesIn(required, env)) {
            return [];
          }
          const why =
            Array.isArray(required.notApplicable) &&
            required.notApplicable.includes(env)
              ? `is not applicable to ${env} (${required.reason ?? "no reason given"})`
              : `does not apply to ${env}`;
          return [
            `flag ${entry.name} requires ${needed}, which ${why}, so the edge can never bind there; remove ${needed} from the requires of ${entry.name}, or mark ${entry.name} not applicable to ${env} with a reason (ADR 0148)`,
          ];
        }),
      );
  });
}

function entryErrors(manifest: FlagManifest): string[] {
  const seen = new Set<string>();
  const declared = new Set(manifest.flags.map((entry) => entry.name));
  return manifest.flags.flatMap((entry) => {
    const errors: string[] = [];
    if (seen.has(entry.name)) {
      errors.push(
        `flag ${entry.name} is declared more than once in ${flagManifestPath}`,
      );
    }
    seen.add(entry.name);
    if (!flagName.test(entry.name)) {
      errors.push(
        `flag ${entry.name} must be lowercase letters, digits and hyphens, starting with a letter`,
      );
    }
    if (!kinds.has(entry.kind)) {
      errors.push(
        `flag ${entry.name} kind must be feature, environment or harness`,
      );
    }
    const applies = Array.isArray(entry.applies) ? entry.applies : [];
    if (applies.length === 0) {
      errors.push(
        `flag ${entry.name} applies must list at least one environment`,
      );
    } else if (!applies.every((env) => environmentName.test(env))) {
      errors.push(
        `flag ${entry.name} applies must list environment names of lowercase letters, digits and hyphens`,
      );
    }
    if (entry.kind === "harness" && applies.some((env) => env !== "local")) {
      errors.push(
        `flag ${entry.name} is a harness flag and applies to more than local; only the local harness reads harness flags, so they apply to local alone and are inert on a managed environment (ADR 0148)`,
      );
    }
    if (entry.pending !== undefined && typeof entry.pending !== "boolean") {
      errors.push(`flag ${entry.name} pending must be true or false`);
    }
    if (entry.requires !== undefined) {
      errors.push(...requiresErrors(entry, declared));
    }
    if (entry.requiresAny !== undefined) {
      errors.push(...requiresAnyErrors(entry, declared));
    }
    if (
      entry.neverRetire !== undefined &&
      typeof entry.neverRetire !== "boolean"
    ) {
      errors.push(`flag ${entry.name} neverRetire must be true or false`);
    } else if (entry.neverRetire === true && entry.kind !== "environment") {
      errors.push(
        `flag ${entry.name} is marked neverRetire but is a ${entry.kind} flag; only an environment flag never retires (ADR 0148)`,
      );
    }
    return [...errors, ...notApplicableErrors(entry), ...retiredErrors(entry)];
  });
}

function retiredErrors(entry: FlagEntry): string[] {
  if (entry.retired !== undefined && typeof entry.retired !== "boolean") {
    return [`flag ${entry.name} retired must be true or false`];
  }
  if (entry.retired === true && entry.kind !== "harness") {
    return [
      `flag ${entry.name} is marked retired but is a ${entry.kind} flag; only a harness flag keeps its entries after retirement. Remove the retired mark from ${entry.name} in ${flagManifestPath}, then rerun.`,
    ];
  }
  return [];
}

function retiredOverlayErrors(repository: Repository): string[] {
  const { environment, flags } = repository;
  if (environment.name !== "local") {
    return [];
  }
  const features = environment.features ?? {};
  return (flags.flags ?? [])
    .filter((entry) => entry.retired === true && features[entry.name] !== true)
    .map(
      (entry) =>
        `flag ${entry.name} is retired but the local overlay sets it to ${features[entry.name] === undefined ? "no value" : "false"}; keep it true, so an older harness bundle still reads it on, or remove the retirement mark`,
    );
}

function overlayFlagErrors(repository: Repository): string[] {
  const { environment, flags } = repository;
  const env = environment.name;
  const applied = committedEnvironment(environment);
  return Object.keys(environment.features ?? {}).flatMap((name) => {
    const entry = flagEntry(flags, name);
    if (!entry) {
      return [
        `flag ${name} is in the ${env} overlay but has no entry in ${flagManifestPath}; add an entry with its kind and the environments it applies to (ADR 0148)`,
      ];
    }
    if (!entry.applies.includes(applied)) {
      return [
        `flag ${name} is in the ${env} overlay but its entry applies to ${entry.applies.join(", ")} only; add ${applied} to its applies or remove it from the ${env} overlay (ADR 0148)`,
      ];
    }
    if (
      environment.features?.[name] === true &&
      entry.notApplicable?.includes(applied)
    ) {
      return [
        `flag ${name} is on in the ${env} overlay but ${flagManifestPath} marks it not applicable to ${applied} (${entry.reason ?? "no reason given"}); keep it off there (ADR 0148)`,
      ];
    }
    return [];
  });
}

function requiresOverlayErrors(repository: Repository): string[] {
  const { environment, flags } = repository;
  const env = environment.name;
  const features = environment.features ?? {};
  return Object.keys(features).flatMap((name) =>
    features[name] === true
      ? requiredFlags(flags, name)
          .filter((needed) => features[needed] !== true)
          .map(
            (needed) =>
              `flag ${name} is on in the ${env} overlay but requires ${needed}, which is off there; set "${needed}": true in the ${env} overlay, or turn ${name} off (ADR 0148)`,
          )
      : [],
  );
}

function requiresAnyOverlayErrors(repository: Repository): string[] {
  const { environment, flags } = repository;
  const env = environment.name;
  const features = environment.features ?? {};
  return Object.keys(features).flatMap((name) => {
    const needed = flagEntry(flags, name)?.requiresAny;
    if (
      features[name] !== true ||
      !Array.isArray(needed) ||
      needed.some((flag) => features[flag] === true)
    ) {
      return [];
    }
    return [
      `flag ${name} is on in the ${env} overlay but requires one of ${needed.join(" or ")}, and none is on there; set ${needed.map((flag) => `"${flag}": true`).join(" or ")} in the ${env} overlay, or turn ${name} off`,
    ];
  });
}

export function flagManifestErrors(repository: Repository): string[] {
  if (!Array.isArray(repository.flags?.flags)) {
    return [`${flagManifestPath} must declare a flags list`];
  }
  return [
    ...entryErrors(repository.flags),
    ...deadEdgeErrors(repository.flags),
    ...overlayFlagErrors(repository),
    ...requiresOverlayErrors(repository),
    ...requiresAnyOverlayErrors(repository),
    ...retiredOverlayErrors(repository),
  ];
}
