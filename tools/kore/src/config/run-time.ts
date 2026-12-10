import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { featureEnabled } from "./features.js";
import type { Environment } from "./types.js";

export const runTimeVariables = {
  publicIPv4: "KORE_PUBLIC_IPV4",
  cloudflareZoneId: "KORE_CLOUDFLARE_ZONE_ID",
  tailnetAddress: "KORE_TAILNET_ADDRESS",
  backupEndpoint: "KORE_BACKUP_ENDPOINT",
} as const;
export type RunTimeName =
  (typeof runTimeVariables)[keyof typeof runTimeVariables];

export interface RunTimeNeed {
  flag: string;
  name: RunTimeName;
}

export const envOnlyRunTimeNames: readonly RunTimeName[] = [
  runTimeVariables.backupEndpoint,
];

export const runTimeNeeds: Readonly<Record<string, readonly RunTimeName[]>> = {
  "database-backups": [runTimeVariables.backupEndpoint],
  "openbao-snapshots": [runTimeVariables.backupEndpoint],
};

export class RunTimeFileError extends Error {}

export function runTimeFilePath(home: string): string {
  return join(home, ".kore", "runtime.env");
}

export interface RunTimeFile {
  path: string;
  mode: number;
  text: string;
}

const assignment = /^([A-Z][A-Z0-9_]*)=(.*)$/;

export function parseRunTimeFile(
  text: string,
  path: string,
): Record<string, string> {
  const values: Record<string, string> = {};
  text.split("\n").forEach((raw, index) => {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) {
      return;
    }
    const match = assignment.exec(line);
    if (match === null) {
      throw new RunTimeFileError(
        `${path} line ${index + 1} is not NAME=value; fix that line`,
      );
    }
    const [, name = "", value = ""] = match;
    values[name] = value.trim();
  });
  return values;
}

const othersBits = 0o077;

export function runTimeValues(
  file: RunTimeFile | undefined,
): Record<string, string> {
  if (file === undefined) {
    return {};
  }
  if ((file.mode & othersBits) !== 0) {
    throw new RunTimeFileError(
      `${file.path} is readable by others; run chmod 600 ${file.path}, then retry`,
    );
  }
  return parseRunTimeFile(file.text, file.path);
}

export type RunTimeReads = {
  stat(path: string): Promise<{ mode: number }>;
  readFile(path: string): Promise<string>;
};

const machineReads: RunTimeReads = {
  stat: (path) => stat(path),
  readFile: (path) => readFile(path, "utf8"),
};

export async function loadRunTimeFile(
  path: string,
  reads: RunTimeReads = machineReads,
): Promise<RunTimeFile | undefined> {
  try {
    const [info, text] = await Promise.all([
      reads.stat(path),
      reads.readFile(path),
    ]);
    return { path, mode: info.mode & 0o777, text };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

export function runTimeValue(
  name: RunTimeName,
  env: NodeJS.ProcessEnv,
  values: Readonly<Record<string, string>>,
): string | undefined {
  return env[name] || values[name] || undefined;
}

export function runTimeNeededBy(
  environment: Pick<Environment, "features">,
  needs: Readonly<Record<string, readonly RunTimeName[]>> = runTimeNeeds,
): RunTimeNeed[] {
  return Object.entries(needs)
    .filter(([flag]) => featureEnabled(environment, flag))
    .flatMap(([flag, names]) => names.map((name) => ({ flag, name })));
}

export function missingRunTimeValues(
  needed: readonly RunTimeNeed[],
  env: NodeJS.ProcessEnv,
  values: Readonly<Record<string, string>>,
): RunTimeNeed[] {
  return needed.filter(
    ({ name }) => runTimeValue(name, env, values) === undefined,
  );
}
