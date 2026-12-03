const namePattern = /^[A-Za-z0-9._-]+$/;

export interface Listing {
  command: string;
  kind: string;
}

export const policyList: Listing = {
  command: "bao policy list -format=json",
  kind: "policy",
};

export const roleList: Listing = {
  command: "bao list -format=json auth/kubernetes/role",
  kind: "Kubernetes-auth role",
};

export function listedNames(listJson: string, listing: Listing): string[] {
  const notAList = new Error(
    `${listing.command} did not print its JSON array of ${listing.kind} names, so the configuration snapshot cannot cover them. Check that the command runs in openbao-0 with the operator token and prints a JSON array of names, then run the proof again`,
  );
  let parsed: unknown;
  try {
    parsed = JSON.parse(listJson);
  } catch {
    throw notAList;
  }
  if (
    !Array.isArray(parsed) ||
    !parsed.every((name): name is string => typeof name === "string")
  ) {
    throw notAList;
  }
  for (const name of parsed) {
    if (!namePattern.test(name)) {
      throw new Error(
        `the ${listing.kind} name ${JSON.stringify(name)} is not a name the snapshot can read safely; refuse the run until it is renamed`,
      );
    }
  }
  return parsed;
}

export function policyNamesFrom(listJson: string): string[] {
  return listedNames(listJson, policyList);
}

export function roleNamesFrom(listJson: string): string[] {
  return listedNames(listJson, roleList);
}

export const kubernetesAuthPath = "auth/kubernetes/";

const kubernetesAuthMount = "kubernetes/";

export function kubernetesAuthFound(listJson: string): boolean {
  try {
    const parsed: unknown = JSON.parse(listJson);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed) ||
      !(kubernetesAuthMount in parsed)
    ) {
      return false;
    }
    const method = parsed[kubernetesAuthMount];
    return (
      typeof method === "object" &&
      method !== null &&
      "type" in method &&
      method.type === "kubernetes"
    );
  } catch {
    return false;
  }
}
