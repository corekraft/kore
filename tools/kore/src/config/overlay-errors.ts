import { homedir } from "node:os";
import { join } from "node:path";
import { acmeDns01TokenDocumentErrors } from "./acme-dns01-token-document.js";
import {
  admissionDenyErrors,
  readAdmissionDenyValues,
} from "./admission-deny-errors.js";
import { alertEmailErrors, alertEmailWarnings } from "./alert-email.js";
import { applicationValuesErrors } from "./application-values.js";
import { backupEndpointErrors } from "./backup-endpoint.js";
import { backupTargetErrors } from "./backup-target.js";
import { canaryProberImageErrors } from "./canary-prober-image.js";
import {
  componentGatedOff,
  featureEnabled,
  platformDnsComponent,
} from "./features.js";
import { exists } from "./files.js";
import { flagManifestErrors } from "./flag-manifest.js";
import { k3sPinErrors } from "./k3s-pin.js";
import { koreLocalSubstrateErrors } from "./kore-local-substrate.js";
import { loadRunTimeFile, runTimeFilePath, runTimeValues } from "./run-time.js";
import { hostPortTableErrors } from "./overlay-port-table.js";
import { providerFlagErrors } from "./provider-flag-errors.js";
import { encryptedSecretFileErrors } from "./secret-files.js";
import {
  suborgIdentityRangeErrors,
  suborgServiceRangeErrors,
} from "./platform-cluster-resolution.js";
import type { Component, Environment, Repository } from "./types.js";

const flagName = /^[a-z][a-z0-9-]*$/;

function featureErrors(environment: Environment): string[] {
  const features: unknown = environment.features;
  if (features === undefined) {
    return [];
  }
  if (!features || typeof features !== "object" || Array.isArray(features)) {
    return ["environment.features must be a map of flag name to true or false"];
  }
  return Object.entries(features).flatMap(([flag, value]) => [
    ...(flagName.test(flag)
      ? []
      : [
          `environment.features name ${flag} must be lowercase letters, digits and hyphens, starting with a letter`,
        ]),
    ...(typeof value === "boolean"
      ? []
      : [`environment.features.${flag} must be true or false`]),
  ]);
}

function featureFlagErrors(
  environment: Environment,
  components: Component[],
): string[] {
  const declared = new Set(Object.keys(environment.features ?? {}));
  return components.flatMap(({ name, kind, featureFlag }) => {
    if (featureFlag === undefined) {
      return [];
    }
    if (kind === "manifest") {
      return [
        `${name}: featureFlag is not supported on a manifest component; gate a helm or local-chart component instead`,
      ];
    }
    if (!flagName.test(featureFlag)) {
      return [
        `${name}: featureFlag ${featureFlag} must be lowercase letters, digits and hyphens, starting with a letter`,
      ];
    }
    return declared.has(featureFlag)
      ? []
      : [
          `${name}: featureFlag ${featureFlag} is not declared in environment.features; add "${featureFlag}": false to the ${environment.name} environment overlay`,
        ];
  });
}

function gatedDependencyErrors(
  environment: Environment,
  components: Component[],
): string[] {
  const byName = new Map(components.map((c) => [c.name, c]));
  return components.flatMap((component) => {
    if (componentGatedOff(environment, component)) {
      return [];
    }
    return component.dependencies.flatMap((dependency) => {
      const target = byName.get(dependency);
      return target && componentGatedOff(environment, target)
        ? [gatedDependencyError(component.name, dependency, target.featureFlag)]
        : [];
    });
  });
}

function gatedDependencyError(
  component: string,
  dependency: string,
  featureFlag: string | undefined,
): string {
  return featureFlag === undefined
    ? `${component}: depends on ${dependency}, which the environment leaves out in componentsOff; leave ${component} out too, or drop the dependency`
    : `${component}: depends on ${dependency}, which feature ${featureFlag} gates off; gate ${component} with the same flag or drop the dependency`;
}

function canaryProberDnsErrors(environment: Environment): string[] {
  return featureEnabled(environment, "canary-prober") &&
    (environment.componentsOff ?? []).includes(platformDnsComponent)
    ? [
        `canary-prober is on, but the environment leaves out ${platformDnsComponent}, which the prober needs for its CA and DNS; turn canary-prober off here, or remove ${platformDnsComponent} from componentsOff`,
      ]
    : [];
}

function unknownOverlayErrors(
  environment: Environment,
  names: Set<string>,
): string[] {
  return Object.keys(environment.componentValues ?? {})
    .filter((componentName) => !names.has(componentName))
    .map(
      (componentName) =>
        `unknown environment component values: ${componentName}`,
    );
}

function unknownLeftOutErrors(
  environment: Environment,
  names: Set<string>,
): string[] {
  const unknown = (environment.componentsOff ?? []).filter(
    (componentName) => !names.has(componentName),
  );
  return unknown.length === 0
    ? []
    : [`unknown environment components left out: ${unknown.join(", ")}`];
}

async function componentSourceErrors(
  repository: Repository,
  manifests: Set<string>,
): Promise<string[]> {
  const sources = Object.entries(repository.environment.componentSources ?? {});
  const present = await Promise.all(
    sources.map(([, path]) => exists(join(repository.root, path))),
  );
  return sources.flatMap(([component, path], index) => [
    ...(manifests.has(component)
      ? []
      : [
          `environment component source for a non-manifest component: ${component}`,
        ]),
    ...(present[index]
      ? []
      : [`${component}: environment source does not exist: ${path}`]),
  ]);
}

async function missingValueFileErrors(
  repository: Repository,
  component: Component,
): Promise<string[]> {
  const candidates = [
    ...(component.values ?? []).map((path) => ({
      path,
      message: `${component.name}: values file does not exist: ${path}`,
    })),
    ...(repository.environment.componentValues?.[component.name] ?? []).map(
      (path) => ({
        path,
        message: `${component.name}: environment values file does not exist: ${path}`,
      }),
    ),
  ];
  const present = await Promise.all(
    candidates.map(({ path }) => exists(join(repository.root, path))),
  );
  return candidates
    .filter((_, index) => !present[index])
    .map(({ message }) => message);
}

async function readRunTimeValues(): Promise<Record<string, string>> {
  return runTimeValues(await loadRunTimeFile(runTimeFilePath(homedir())));
}

export async function overlayErrors(repository: Repository): Promise<string[]> {
  const { environment, catalog } = repository;
  const components: Component[] = catalog.components ?? [];
  const names = new Set(components.map((component) => component.name));
  const manifests = new Set(
    components.filter((c) => c.kind === "manifest").map((c) => c.name),
  );
  return [
    ...featureErrors(environment),
    ...(await acmeDns01TokenDocumentErrors(repository)),
    ...alertEmailErrors(environment),
    ...providerFlagErrors(environment),
    ...suborgServiceRangeErrors(environment),
    ...suborgIdentityRangeErrors(environment),
    ...flagManifestErrors(repository),
    ...koreLocalSubstrateErrors(repository),
    ...backupTargetErrors(repository),
    ...admissionDenyErrors(
      environment,
      await readAdmissionDenyValues(repository.root),
    ),
    ...(await encryptedSecretFileErrors(repository.root, environment)),
    ...(await backupEndpointErrors(
      environment,
      process.env,
      readRunTimeValues,
    )),
    ...canaryProberImageErrors(repository),
    ...k3sPinErrors(repository),
    ...featureFlagErrors(environment, components),
    ...gatedDependencyErrors(environment, components),
    ...canaryProberDnsErrors(environment),
    ...unknownOverlayErrors(environment, names),
    ...unknownLeftOutErrors(environment, names),
    ...(await applicationValuesErrors(repository)),
    ...(await componentSourceErrors(repository, manifests)),
    ...(await hostPortTableErrors(repository)),
    ...(
      await Promise.all(
        components.map((component) =>
          missingValueFileErrors(repository, component),
        ),
      )
    ).flat(),
  ];
}

export function overlayWarnings(repository: Repository): string[] {
  return alertEmailWarnings(repository);
}
