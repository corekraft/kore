import type { ChartDeliveryValues, SealedSecrets } from "./chart-delivery.js";
import type { GoldenPathIngressValues } from "./golden-path-ingress.js";
export type Phase =
  "bootstrap" | "core" | "observability" | "configuration" | "enforcement";
export type Owner = "kore" | "argocd";
export type ComponentKind = "helm" | "local-chart" | "manifest";

export interface Versions {
  $schema?: string;
  tools: Record<string, string>;
  kubernetes: string;
  components: Record<string, string>;
  images: Record<string, string>;
}

export interface Component {
  name: string;
  phase: Phase;
  namespace: string;
  kind: ComponentKind;
  repository?: string;
  chart?: string;
  source?: string;
  version: string;
  ownsCRDs: string[];
  ownsCRDGroups?: string[];
  featureFlag?: string;
  owner?: Owner;
  meshEnrolled?: boolean;
  sharedGatewayRoutes?: boolean;
  sharedGatewayRouteFlag?: string;
  startsAfterDelivery?: boolean;
  dependencies: string[];
  timeout: string;
  values?: string[];
  readiness: string[];
  readinessFlags?: Record<string, string>;
  valuesFlags?: Record<string, string>;
  layersFilteredByValuesFlags?: boolean;
  helm?: HelmOptions;
  patches?: ProbePatch[];
  archive?: ChartArchive;
}

export interface ChartArchive {
  path: string;
  sha256: string;
}

export interface ProbePatch {
  target: { kind: string; name: string; container: string };
  reason: string;
  probes: Partial<
    Record<
      "livenessProbe" | "readinessProbe" | "startupProbe",
      Record<string, number>
    >
  >;
}

export interface HelmOptions {
  forceConflicts?: boolean;
  takeOwnership?: boolean;
  wait?: false;
  reason?: string;
}

export interface Catalog {
  $schema?: string;
  components: Component[];
}

export interface K3dCluster {
  clusterName: string;
  serviceCidr: string;
  ports: K3dPort[];
  servers?: number;
  agents?: number;
}

export interface K3dPort {
  hostAddress: string;
  hostPort: number;
  loadBalancerPort: number;
  optional?: boolean;
  protocol?: "tcp" | "udp";
  featureFlag?: string;
  optOut?: boolean;
}

export type FlagKind = "feature" | "environment" | "harness";

export interface FlagEntry {
  name: string;
  kind: FlagKind;
  applies: string[];
  neverRetire?: boolean;
  retired?: boolean;
  requires?: string[];
  pending?: boolean;
  notApplicable?: string[];
  reason?: string;
}

export interface FlagManifest {
  $schema?: string;
  flags: FlagEntry[];
}

export interface GatewayRef {
  namespace: string;
  name: string;
  port: number;
}

export interface GatewayEntry extends GatewayRef {
  issuer: string;
}

export interface BackupTargetDeclaration {
  endpoint: string;
  bucket: string;
  region: string;
  pathStyle: boolean;
  caBundle?: string;
  credentials: { secret: string };
  kind: "interim" | "off-host";
}

export interface BackupFacts {
  targetKind: BackupTargetDeclaration["kind"];
  services: Record<
    string,
    { hasData: boolean; backedUpDatabases?: readonly string[] | undefined }
  >;
}

export interface BackupDatabaseTarget {
  database: string;
  bucket: string;
  credentials: { secret: string };
  servicePath: {
    organization: string;
    suborganization: string;
    service: string;
  };
}

export interface BackupDeclaration {
  target: BackupTargetDeclaration;
  databaseTargets?: BackupDatabaseTarget[];
  retention: { daily: number };
  schedule: string;
}

export interface Environment extends SealedSecrets {
  $schema?: string;
  name: string;
  provider: "k3d" | "managed";
  kubeContext: string;
  nodeCount?: number;
  committedFraction?: number;
  cluster?: {
    profile: string;
    kubernetesVersion: string;
    driver: string;
    containerRuntime: string;
    cpus: number;
    memoryMB: number;
    diskSize: string;
    serviceCidr?: string;
    kubelet?: {
      kubeReserved?: { cpu?: string; memory?: string };
      systemReserved?: { cpu?: string; memory?: string };
      evictionHard?: {
        memory?: string;
        nodefsAvailable?: string;
        nodefsInodesFree?: string;
        imagefsAvailable?: string;
        imagefsInodesFree?: string;
      };
      imageGCHighThresholdPercent?: number;
      imageGCLowThresholdPercent?: number;
      shutdownGracePeriod?: string;
      shutdownGracePeriodCriticalPods?: string;
    };
    diskReserve?: string;
  };
  k3d?: K3dCluster;
  registry: { address: string };
  platformMirror?: string;
  imageInventory?: "audit" | "enforce";
  exemptionCheck?: "audit" | "enforce";
  enrollmentExemptions?: Record<string, string>;
  providerOwnedCRDGroups?: Record<string, string>;
  features?: Record<string, boolean>;
  goldenPathProofFlag?: string;
  componentsOff?: string[];
  backup?: BackupDeclaration;
  alertEmail?: {
    addresses?: string[];
    smtp?: { host?: string; port?: number; from?: string };
  };
  platform: { domain: string; organizationId: string; internalDomain?: string };
  gateway?: GatewayRef;
  gateways?: { internal?: GatewayEntry; external?: GatewayEntry };
  secrets: { storeName: string; sourceNamespace: string };
  telemetry: { otlpEndpoint: string };
  componentValues?: Record<string, string[]>;
  componentSources?: Record<string, string>;
}

export type SeedProvenance =
  { signed: true; issuer: string; identity: string } | { signed: false };
export interface SeedEvidence {
  method: string;
  source: string;
  checked: string;
  provenance: SeedProvenance;
}

export interface Seed {
  image: string;
  catalogImage: string;
  component: string;
  reason: string;
  evidence: SeedEvidence;
}

export interface SeedManifest {
  $schema?: string;
  seeds: Seed[];
}

export interface ApprovedImage {
  image: string;
  name: string;
  component: string;
  evidence: SeedEvidence;
}

export interface ApprovedImageManifest {
  $schema?: string;
  images: ApprovedImage[];
}

export type ReadinessCapability =
  | "controller"
  | "registry"
  | "trust-policy"
  | "shared-configuration"
  | "platform-api"
  | "endpoint"
  | "health-condition";

export interface ReadinessRequirement {
  name: string;
  step: number;
  capability: ReadinessCapability;
  components?: string[];
  platformChecks?: string[];
}

export interface ReadinessManifest {
  $schema?: string;
  version: 1;
  requirements: ReadinessRequirement[];
}

export interface GoldenPathDeliveryValues {
  repoURL: string;
  revision: string;
  environment: string;
  templateImages: Record<string, { image: string; digest: string }>;
  appImages?: Record<string, { frontend: string; bff: string }>;
  claimedNames?: Record<string, string[]>;
  ingress: GoldenPathIngressValues;
  serviceListenerSets?: boolean;
  goldenPathExternalFrontend?: boolean;
  goldenPathSessionClaimPruneGuard?: boolean;
  sharedGateway?: boolean;
  templateAdmission?: boolean;
  safetyDefaults?: boolean;
  imageDigestEnv?: boolean;
  serviceIdentity?: boolean;
  bffSharedSession?: boolean;
  bffNoTokens?: boolean;
  followMain?: boolean;
  followProof?: string;
  serviceDatabases?: boolean;
  migrationHook?: boolean;
  dynamicDdlCredential?: boolean;
  undercurrentDelivery?: boolean;
  appDelivery?: boolean;
  appImageGhcrPull?: boolean;
  registryAddress?: string;
  autoscaling?: boolean;
  serviceRecords?: boolean;
  suborgTenancy?: boolean;
  signin?: { issuerUri: string } | undefined;
  preview?: GoldenPathPreviewValues | undefined;
}

type PreviewComponent = { digest: string; attestation: string };

export interface GoldenPathPreviewValues {
  suborg: string;
  service: string;
  flag: string;
  components: Partial<Record<"frontend" | "bff", PreviewComponent>>;
}

export interface Repository {
  root: string;
  versions: Versions;
  seeds: SeedManifest;
  readiness: ReadinessManifest;
  approved: ApprovedImageManifest;
  catalog: Catalog;
  environment: Environment;
  flags: FlagManifest;
  imageTrustValues?: Record<string, unknown> | undefined;
  k3sHostPin?: string | undefined;
  registryComponentValues?: Record<string, Record<string, unknown>> | undefined;
  chartDelivery?: ChartDeliveryValues | undefined;
  goldenPathDelivery?: GoldenPathDeliveryValues | undefined;
  suborgDelivery?: { repoURL: string } | undefined;
  sopsRecipients?: string[] | undefined;
  serviceRecords?: import("./service-registrations.js").ServiceRecord[];
  backupFacts?: BackupFacts | undefined;
  suborgs?: readonly string[] | undefined;
  foreignNames?: readonly string[] | undefined;
  applicationImages?: readonly ApplicationImage[] | undefined;
  warnings?: string[] | undefined;
}

export interface ApplicationImage {
  service: string;
  file: string;
  repository?: string | undefined;
  digests: string[];
}
