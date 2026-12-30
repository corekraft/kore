import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { componentValues } from "./component-values.js";
import type { Component, Environment } from "./types.js";

const openbaoSnapshotsFlag = "openbao-snapshots";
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
    `the OpenBao seal key id is not set for ${environment.name}: set current_key_id in the static seal block of a values file the OpenBao render reads for ${environment.name}, or turn openbao-snapshots off`,
  ];
}

async function configLayer(path: string): Promise<string | undefined> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    throw new Error(
      `${path} is unreadable: ${String(error)}; restore it, since the OpenBao render reads it too`,
    );
  }
  return raftConfigOf(parseLayer(path, text));
}

function parseLayer(path: string, text: string): OpenBaoValues {
  try {
    return JSON.parse(text) as OpenBaoValues;
  } catch {
    throw new Error(
      `${path} is not JSON, so the OpenBao seal key id cannot be read from it: write that values layer as JSON, or turn openbao-snapshots off`,
    );
  }
}

function raftConfigOf(values: OpenBaoValues): string | undefined {
  const config = values.server?.ha?.raft?.config;
  return typeof config === "string" ? config : undefined;
}

export async function loadOpenBaoSealKeyId(
  root: string,
  environment: Environment,
  component: Component | undefined,
): Promise<string | undefined> {
  if (
    component === undefined ||
    environment.features?.[openbaoSnapshotsFlag] !== true
  ) {
    return undefined;
  }
  return sealKeyIdOf(await winningConfig(root, environment, component));
}

async function winningConfig(
  root: string,
  environment: Environment,
  component: Component,
): Promise<string | undefined> {
  let config: string | undefined;
  for (const path of componentValues({ environment }, component)) {
    config = (await configLayer(join(root, path))) ?? config;
  }
  return config;
}

export async function sealKeyIdOfEnvironment(
  root: string,
  environment: Environment,
  component: Component,
): Promise<string> {
  const sealKeyId = sealKeyIdOf(
    await winningConfig(root, environment, component),
  );
  if (sealKeyId === undefined) {
    throw new Error(
      `the OpenBao config that ${environment.name} lists wins with no static seal block, so it names no current_key_id: add the static seal block to a values layer that ${environment.name} lists for openbao, then render again. The common value is not used.`,
    );
  }
  return sealKeyId;
}
