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
  dynamicDdlCredential?: true;
  platformMirror?: string;
  appliedCommit?: string;
  inClusterCa?: true;
  workloadDefaults?: true;
  pvcOwnership?: true;
  listenerSetHostnameOwnership?: true;
  externalGatewayAdmission?: true;
  externalGatewayIssuer?: string;
  syncWindow?: true;
  organizationId?: string;
  gatewayName?: string;
  gatewayNamespace?: string;
  sealedSecretDelivery?: { environment: string; repoURL: string };
  sealedSecretNamespaces?: string[];
}
