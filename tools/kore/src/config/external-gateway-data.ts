import { serviceHasData } from "./service-data.js";
import type { BackupTargetDeclaration } from "./types.js";

export type BackupKind = BackupTargetDeclaration["kind"];

export interface ExternalDataInput {
  file: string;
  stem: string;
  manifest: unknown;
  backupKind: BackupKind | undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function externalDataErrors(input: ExternalDataInput): string[] {
  const { file, stem, manifest, backupKind } = input;
  const spec = isRecord(manifest) ? manifest.spec : undefined;
  if (
    !isRecord(spec) ||
    spec.gateway !== "external" ||
    backupKind !== "interim" ||
    !serviceHasData(manifest)
  ) {
    return [];
  }
  return [
    `${file}: service ${stem} sets gateway: external and has data, but the environment's backup.target kind is interim, so its data has no off-host backup: set spec.gateway to internal until an off-host target exists, or declare an off-host backup.target in the environment overlay and set its kind to off-host (ADR 0155)`,
  ];
}
