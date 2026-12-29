import { reasonOf, type ProofCalls } from "./openbao-local-login-calls.js";
import { proofContext, proofNamespace } from "./openbao-local-login-names.js";

const boundVolumes = `{range .items[?(@.spec.volumeName)]}{.spec.volumeName}{"\\n"}{end}`;

export const findVolumesByHand = `Find the volumes by hand with kubectl --context ${proofContext} get persistentvolume.`;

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
