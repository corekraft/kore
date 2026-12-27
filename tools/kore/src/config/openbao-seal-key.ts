import { access, readFile } from "node:fs/promises";
import { join } from "node:path";

const openbaoSnapshotsFlag = "openbao-snapshots";
const commonValues = "infra/environments/common/values/openbao.yaml";
const currentKeyId = /seal\s+"static"\s*\{[^}]*?current_key_id\s*=\s*"([^"]+)"/;

interface OpenBaoValues {
  server?: { ha?: { raft?: { config?: unknown } } };
}

export function sealKeyIdOf(config: string | undefined): string | undefined {
  return config === undefined ? undefined : currentKeyId.exec(config)?.[1];
}

export function sealKeyRefusals(
  environment: { name: string; features?: Record<string, boolean> | undefined },
  sealKeyId: string | undefined,
): string[] {
  if (
    environment.features?.[openbaoSnapshotsFlag] !== true ||
    sealKeyId !== undefined
  ) {
    return [];
  }
  return [
    `the OpenBao seal key id is not set for ${environment.name}: set current_key_id in the static seal block of infra/environments/${environment.name}/values/openbao.yaml or in ${commonValues}, or turn openbao-snapshots off`,
  ];
}

async function configOf(path: string): Promise<string | undefined> {
  try {
    await access(path);
  } catch {
    return undefined;
  }
  const values = JSON.parse(await readFile(path, "utf8")) as OpenBaoValues;
  const config = values.server?.ha?.raft?.config;
  return typeof config === "string" ? config : undefined;
}

export async function loadOpenBaoSealKeyId(
  root: string,
  environmentName: string,
): Promise<string | undefined> {
  const overlay = await configOf(
    join(root, "infra/environments", environmentName, "values/openbao.yaml"),
  );
  return sealKeyIdOf(overlay ?? (await configOf(join(root, commonValues))));
}
