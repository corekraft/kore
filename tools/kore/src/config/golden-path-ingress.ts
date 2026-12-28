export interface GoldenPathIngressValues {
  platformDomain: string;
  gatewayClassName: string;
  recordOrganizationHost?: boolean;
  platformOrganization?: string;
  internalDomain?: string;
  internalGateway?: { name: string; namespace: string };
  externalGateway?: { name: string; namespace: string; issuer?: string };
  databaseOperator?: { namespace: string; podLabel: string };
  meshProbeCIDR?: string;
}
