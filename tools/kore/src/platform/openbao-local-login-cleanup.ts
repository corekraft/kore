import {
  failure,
  reasonOf,
  type ProofCalls,
} from "./openbao-local-login-calls.js";
import {
  proofContext,
  proofNamespace,
  proofRelease,
} from "./openbao-local-login-names.js";

const boundVolumes = `{range .items[?(@.spec.volumeName)]}{.spec.volumeName}{"\\n"}{end}`;

export const findVolumesByHand = `Find the volumes by hand with kubectl --context ${proofContext} get persistentvolume.`;

export const deleteVolumesByHand = `${findVolumesByHand} Then delete each volume whose claim is in namespace ${proofNamespace} by name with kubectl --context ${proofContext} delete persistentvolume <name>.`;

export async function deleteNamespace(calls: ProofCalls): Promise<void> {
  await calls.kubectl("delete namespace", [
    "delete",
    "namespace",
    proofNamespace,
    "--ignore-not-found",
    "--wait=true",
    "--timeout=10m",
  ]);
}

export async function removeRelease(calls: ProofCalls): Promise<void> {
  const result = await calls.raw("helm", [
    "uninstall",
    proofRelease,
    "--namespace",
    proofNamespace,
    "--kube-context",
    proofContext,
    "--wait",
  ]);
  if (result.code !== 0 && !/not found/.test(result.stderr)) {
    throw failure("helm uninstall", result);
  }
}

export async function claimedVolumes(calls: ProofCalls): Promise<string[]> {
  try {
    const names = await calls.kubectl("get persistentvolumeclaims", [
      "get",
      "persistentvolumeclaim",
      "--namespace",
      proofNamespace,
      "--output",
      `jsonpath=${boundVolumes}`,
    ]);
    return names.split(/\s+/).filter((name) => name !== "");
  } catch (error) {
    throw new Error(`${reasonOf(error)}. ${findVolumesByHand}`);
  }
}

export async function deleteVolumes(
  calls: ProofCalls,
  names: string[],
): Promise<void> {
  if (names.length === 0) {
    return;
  }
  try {
    await calls.kubectl("delete persistentvolume", [
      "delete",
      "persistentvolume",
      ...names,
      "--ignore-not-found",
    ]);
  } catch (error) {
    throw new Error(`${reasonOf(error)}. ${deleteVolumesByHand}`);
  }
}
