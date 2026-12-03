import { mkdir, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export const nodeCaDirectory = "/etc/kore/registry-ca";
export const registryCaFile = "ca.crt";
export const nodeRegistriesFile = "/etc/rancher/k3s/registries.yaml";
export const registriesFileName = "registries.yaml";

export function k3dTrustDirectory(
  clusterName: string,
  home: string = homedir(),
): string {
  return join(home, ".kore", "k3d", clusterName, "registry-trust");
}

export function k3sRegistriesYaml(registryAddress: string): string {
  return [
    "configs:",
    `  ${JSON.stringify(registryAddress)}:`,
    "    tls:",
    `      ca_file: ${nodeCaDirectory}/${registryCaFile}`,
    "",
  ].join("\n");
}

export async function writeK3dRegistriesConfig(
  directory: string,
  registryAddress: string,
): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, registriesFileName),
    k3sRegistriesYaml(registryAddress),
  );
}

export async function writeK3dRegistryCa(
  directory: string,
  ca: string,
): Promise<void> {
  await mkdir(directory, { recursive: true });
  const temporary = join(directory, `${registryCaFile}.tmp`);
  await writeFile(temporary, ca);
  await rename(temporary, join(directory, registryCaFile));
}

export function k3dTrustVolumeArgs(trustDirectory: string): string[] {
  return [
    "--volume",
    `${trustDirectory}:${nodeCaDirectory}@all`,
    "--volume",
    `${join(trustDirectory, registriesFileName)}:${nodeRegistriesFile}@all`,
  ];
}
