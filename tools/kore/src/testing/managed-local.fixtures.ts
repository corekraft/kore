import { loadRepository, type Repository } from "../config/index.js";

export const managedClusterSettings = {
  profile: "kore-local",
  kubernetesVersion: "1.37.2",
  driver: "external",
  containerRuntime: "containerd",
  cpus: 4,
  memoryMB: 8192,
  diskSize: "40g",
  serviceCidr: "10.96.0.0/12",
};

export async function loadManagedLocal(start?: string): Promise<Repository> {
  const base = await loadRepository("local", start);
  const {
    k3d: _k3d,
    providerOwnedCRDGroups: _providerOwned,
    ...environment
  } = base.environment;
  return {
    ...base,
    environment: {
      ...environment,
      provider: "managed",
      kubeContext: "kore-local",
      cluster: managedClusterSettings,
    },
  };
}
