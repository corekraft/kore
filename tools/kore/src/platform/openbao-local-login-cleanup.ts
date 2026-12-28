import type { ProofCalls } from "./openbao-local-login-calls.js";
import {
  proofContext,
  proofNamespace,
  proofRelease,
} from "./openbao-local-login-names.js";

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
    throw new Error(`helm uninstall failed with exit code ${result.code}`);
  }
}
