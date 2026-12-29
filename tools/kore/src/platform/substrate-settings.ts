import { CommandError } from "../runtime/index.js";
import { kubectl, type ClusterReads } from "./substrate-cluster.js";
import type { SubstrateSettings } from "./substrate-start.js";

export const substrateRelease = "kore-agent-substrate";
export const substrateNamespace = "ate-system";
export const serviceRelease = "kore-agent-runtime";
export const serviceDeployment = "agent-runtime";
export const sandboxApiFlag = "agent-runtime.sandbox-api";

export function sandboxApiValuesFile(sandboxApi: boolean): string {
  return JSON.stringify({ flags: { [sandboxApiFlag]: sandboxApi } });
}

export function configuredSandboxApi(text: string | undefined): boolean {
  if (text === undefined) {
    return false;
  }
  let parsed: { flags?: Record<string, unknown> };
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `The flag file of the environment is not JSON (${String(error)}). Fix the JSON in infra/environments/local/flags/agent-runtime.json, then run kore platform up --environment local again.`,
    );
  }
  const value = parsed.flags?.[sandboxApiFlag];
  if (value === undefined) {
    return false;
  }
  if (typeof value !== "boolean") {
    throw new Error(
      `The flag file of the environment sets ${sandboxApiFlag} to ${JSON.stringify(value)}, which is not true or false. Set it to true or false in infra/environments/local/flags/agent-runtime.json, then run kore platform up --environment local again.`,
    );
  }
  return value;
}

async function helmValues(
  reads: ClusterReads,
  release: string,
  namespace: string,
): Promise<Record<string, unknown>> {
  const { stdout } = await reads.runner.run(
    "helm",
    [
      "get",
      "values",
      release,
      "--namespace",
      namespace,
      "--kube-context",
      reads.kubeContext,
      "--all",
      "-o",
      "json",
    ],
    { capture: true },
  );
  try {
    return JSON.parse(stdout) as Record<string, unknown>;
  } catch (error) {
    throw new Error(
      `The values of the release ${release} in ${namespace} are not JSON (${String(error)}). Run helm get values ${release} --namespace ${namespace} --kube-context ${reads.kubeContext} --all to see them, fix the release, then run kore platform up --environment local again.`,
    );
  }
}

export async function readSettings(
  reads: ClusterReads,
  serviceNamespace: string,
): Promise<SubstrateSettings> {
  const substrate = (await helmValues(
    reads,
    substrateRelease,
    substrateNamespace,
  )) as {
    store?: { substrateWrites?: unknown };
    apiServer?: { bootstrapOwners?: unknown };
  };
  const service = (await helmValues(
    reads,
    serviceRelease,
    serviceNamespace,
  )) as {
    flags?: Record<string, unknown>;
  };
  const owners = substrate.apiServer?.bootstrapOwners ?? [];
  if (
    !Array.isArray(owners) ||
    !owners.every((owner) => typeof owner === "string")
  ) {
    throw new Error(
      `The release ${substrateRelease} has apiServer.bootstrapOwners that is not a list of names. Run helm get values ${substrateRelease} --namespace ${substrateNamespace} --kube-context ${reads.kubeContext} --all to see them, fix the release, then run kore platform up --environment local again.`,
    );
  }
  return {
    storeWrites: substrate.store?.substrateWrites === true,
    bootstrapOwners: owners as string[],
    sandboxApi: service.flags?.[sandboxApiFlag] === true,
  };
}

export async function releaseInstalled(
  reads: ClusterReads,
  release: string,
  namespace: string,
): Promise<boolean> {
  try {
    await helmValues(reads, release, namespace);
    return true;
  } catch (error) {
    if (
      error instanceof CommandError &&
      /release: not found/.test(error.result.stderr)
    ) {
      return false;
    }
    throw error;
  }
}

export async function waitForServiceRollout(
  reads: ClusterReads,
  serviceNamespace: string,
): Promise<void> {
  await kubectl(reads, [
    "rollout",
    "status",
    `deployment/${serviceDeployment}`,
    "-n",
    serviceNamespace,
    "--timeout=600s",
  ]);
}
