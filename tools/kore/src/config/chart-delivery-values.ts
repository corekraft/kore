import {
  featureEnabled,
  pvcOwnershipAdmissionFlag,
  signinTestUserProofFlag,
} from "./features.js";
import { serviceNamespace } from "./service-namespace.js";
import type { Environment } from "./types.js";

export interface ChartDeliveryValues {
  charts: Record<string, { chart: string; digest: string }>;
  namespaces: Record<string, string>;
  gatewayClassName: string;
  platformDomain: string;
  platformHostname: string;
  releaseValues?: Record<string, string[]>;
  releaseOrder?: string[];
  databaseRoutes?: true;
  serviceClassInstances?: true;
  databaseRoleSplit?: true;
  databaseBackups?: true;
  backupNamespaces?: string[];
  backupRequests?: true;
  backupWatcher?: true;
  dynamicDdlCredential?: true;
  platformMirror?: string;
  appliedCommit?: string;
  inClusterCa?: true;
  workloadDefaults?: true;
  pvcOwnership?: true;
  signinTestUserGuard?: true;
  signinTestUserFlagsNamespace?: string;
  listenerSetHostnameOwnership?: true;
  externalGatewayAdmission?: true;
  externalGatewayIssuer?: string;
  syncWindow?: true;
  argocdCoreSyncWaves?: true;
  organizationId?: string;
  gatewayName?: string;
  gatewayNamespace?: string;
  sealedSecretDelivery?: { environment: string; repoURL: string };
  sealedSecretNamespaces?: string[];
}

export function constraintAdmissionValues(
  environment: Pick<Environment, "features" | "name">,
): Pick<
  ChartDeliveryValues,
  "pvcOwnership" | "signinTestUserGuard" | "signinTestUserFlagsNamespace"
> {
  return {
    ...(featureEnabled(environment, pvcOwnershipAdmissionFlag)
      ? { pvcOwnership: true as const }
      : {}),
    ...(featureEnabled(environment, signinTestUserProofFlag)
      ? {
          signinTestUserGuard: true as const,
          signinTestUserFlagsNamespace: serviceNamespace(
            "undercurrent",
            environment.name,
          ),
        }
      : {}),
  };
}
