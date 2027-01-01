import type { Runner } from "../runtime/index.js";
import { errorText, kubectl } from "./backup-on-demand-read.js";
import { OpenBaoRefusedError } from "./backup-openbao-manifest.js";

export const RESTORE_OBJECT_NAMES = {
  namespace: "kore-backup",
  serviceAccount: "kore-backup-openbao-restore",
} as const;

export interface RestoreObjectReader {
  hasNamespace: (namespace: string) => Promise<boolean>;
  hasServiceAccount: (namespace: string, name: string) => Promise<boolean>;
}

export async function refuseIfRestoreObjectsAbsent(
  reader: RestoreObjectReader,
): Promise<void> {
  const { namespace, serviceAccount } = RESTORE_OBJECT_NAMES;
  if (!(await reader.hasNamespace(namespace))) {
    throw new OpenBaoRefusedError(
      `the namespace ${namespace} is absent, so the OpenBao restore did not run; the flag database-backups creates it; the flag goes on only through harness flag activate, after its recorded proof; the restore stays refused until then`,
    );
  }
  if (!(await reader.hasServiceAccount(namespace, serviceAccount))) {
    throw new OpenBaoRefusedError(
      `the ServiceAccount ${serviceAccount} in namespace ${namespace} is absent, so the OpenBao restore did not run; the release chart declares it while openbao-restore-login and database-backups are on, and the restore command of Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660) creates it; the restore stays refused until then`,
    );
  }
}

async function kubectlObjectPresent(
  runner: Runner,
  kubeContext: string,
  kind: string,
  name: string,
  namespace: string | undefined,
): Promise<boolean> {
  try {
    const stdout = await kubectl(runner, kubeContext, [
      "get",
      kind,
      name,
      ...(namespace === undefined ? [] : ["-n", namespace]),
      "--ignore-not-found",
      "-o",
      "name",
    ]);
    return stdout.trim() !== "";
  } catch (error) {
    throw new Error(
      `could not read the ${kind} ${name} in ${kubeContext}: ${errorText(error)}. Check the cluster with kubectl --context ${kubeContext} cluster-info, then run the restore again`,
    );
  }
}

export function kubectlRestoreObjectReader(
  runner: Runner,
  kubeContext: string,
): RestoreObjectReader {
  return {
    hasNamespace: (namespace) =>
      kubectlObjectPresent(
        runner,
        kubeContext,
        "namespace",
        namespace,
        undefined,
      ),
    hasServiceAccount: (namespace, name) =>
      kubectlObjectPresent(
        runner,
        kubeContext,
        "serviceaccount",
        name,
        namespace,
      ),
  };
}
