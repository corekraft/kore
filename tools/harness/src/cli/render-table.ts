export const RENDER_CHART = "infra/charts/golden-path-workload";

const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

export const WORKLOAD = [
  "--set",
  "service=auth",
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
  "--set",
  "ingress.host=auth.acme.kore.internal",
  "--set",
  "ingress.gatewayClassName=agentgateway",
];
export const OWN_GATEWAY = ["--set", "ingress.issuer=kore-local-ca"];
export const SHARED_GATEWAY = [
  "--set",
  "ingress.sharedGateway.name=kore-shared",
  "--set",
  "ingress.sharedGateway.namespace=kore-system",
  "--set",
  "ingress.sharedGateway.domain=acme.kore.internal",
];
export interface TaggedToggle {
  flag: string;
  args: readonly string[];
}

export const TAGGED_TOGGLES: readonly TaggedToggle[] = [
  {
    flag: "golden-path-signin",
    args: [
      "--set",
      "signin.enabled=true",
      "--set-string",
      "signin.issuerUri=https://keycloak.kore.internal/realms/platform",
    ],
  },
  {
    flag: "golden-path-safety-defaults",
    args: ["--set", "safetyDefaults=true"],
  },
  {
    flag: "autoscaling-defaults",
    args: ["--set", "autoscaling.enabled=true"],
  },
  {
    flag: "golden-path-service-identity",
    args: ["--set", "serviceIdentity=true"],
  },
];

export const MIGRATION = [
  "--set",
  "migration.enabled=true",
  "--set",
  "features.app-delivery=true",
  "--set-json",
  `migration.command=${JSON.stringify(["node", "--experimental-strip-types", "src/migrate-main.ts"])}`,
  "--set",
  "migration.credentialSecret.name=auth-db-ddl",
  "--set",
  "migration.connectionSecret.name=auth-db-connection",
  "--set-json",
  'databases=[{"name":"auth-db","version":17,"size":"1Gi","retentionPolicy":"Retain"}]',
];

export interface RenderTable {
  chart: string;
  workload: readonly string[];
  gateways: readonly (readonly string[])[];
  toggles: readonly TaggedToggle[];
}

export function renderTableOf(): RenderTable {
  return {
    chart: RENDER_CHART,
    workload: [...WORKLOAD, ...MIGRATION],
    gateways: [OWN_GATEWAY, SHARED_GATEWAY],
    toggles: TAGGED_TOGGLES,
  };
}
