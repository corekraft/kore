import type { ChartDeliveryValues } from "./chart-delivery.js";
export type Phase =
  "bootstrap" | "core" | "observability" | "configuration" | "enforcement";
/** Who reconciles a release: kore through Helm, or the platform Argo CD (ADR 0043). */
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
  /** API groups whose CRDs this component's controller installs at runtime. */
  ownsCRDGroups?: string[];
  /**
   * Feature flag from the environment overlay's `features:` map. When the
   * flag is off the component is validated and rendered but never installed;
   * status reports it as gated off.
   */
  featureFlag?: string;
  /**
   * The release's desired-state owner; omitted means `kore`. `argocd` takes
   * effect only while `platform-argocd-delivery` is on (ADR 0043).
   */
  owner?: Owner;
  /**
   * Whether the platform labels this component's namespace
   * `istio.io/dataplane-mode: ambient` once the component is enabled. Helm
   * creates the namespace unlabelled; kore owns only the label.
   */
  meshEnrolled?: boolean;
  /**
   * Whether the component attaches a route to the shared Gateway. While
   * `platform-shared-gateway` is on, the platform labels its namespace
   * `platform.kore.dev/shared-gateway: "true"` so the Gateway admits the route
   * (ADR 0134). Helm creates the namespace unlabelled; kore owns only the label.
   */
  sharedGatewayRoutes?: boolean;
  /**
   * With `sharedGatewayRoutes`, the flag under which the route renders at all.
   * The namespace is labelled only while that flag is on as well, so the flag
   * off changes no namespace (ADR 0132).
   */
  sharedGatewayRouteFlag?: string;
  /**
   * Whether kore reconciles this Helm release only after Argo CD has delivered
   * what it owns, and every Application is Synced and Healthy, so its workloads
   * start on a cluster that has settled. A staged release is owned by kore.
   * The release's order among the staged ones follows the catalog (ADR 0113).
   */
  startsAfterDelivery?: boolean;
  dependencies: string[];
  timeout: string;
  values?: string[];
  readiness: string[];
  /** Readiness resources that exist only while a flag is on, keyed by resource (issue 1884). */
  readinessFlags?: Record<string, string>;
  /** Value files that carry only a flag's numbers, keyed by the file in values, with the flag as value; a flag-off file is not passed to Helm (issue 1593). */
  valuesFlags?: Record<string, string>;
  helm?: HelmOptions;
  /** Probe fields a chart gives no value for, applied by a Helm post-renderer (see the probe patches ADR). */
  patches?: ProbePatch[];
}

/** A rendered workload container whose probe fields kore sets after Helm renders. */
export interface ProbePatch {
  target: { kind: string; name: string; container: string };
  /** Why the chart cannot be tuned through its own values. */
  reason: string;
  probes: Partial<
    Record<
      "livenessProbe" | "readinessProbe" | "startupProbe",
      Record<string, number>
    >
  >;
}

/** Per-component Helm behavior that is off unless the catalog opts in. */
export interface HelmOptions {
  /**
   * Upgrade with server-side apply `--force-conflicts`, for a release whose
   * controller co-owns fields of the release's own objects.
   */
  forceConflicts?: boolean;
  /**
   * Upgrade with `--take-ownership`, for a release that adopts objects an
   * earlier kubectl apply created (the manifest-to-chart conversion, ADR 0137),
   * so Helm does not refuse them for missing ownership metadata.
   */
  takeOwnership?: boolean;
  /**
   * `false` makes Helm wait for hooks only, not for the release's resources, for
   * a resources-only release whose claim binds when its consumer starts. The
   * consumer's own readiness check proves the volume.
   */
  wait?: false;
  /** Why; required when forceConflicts is set or wait is false. */
  reason?: string;
}

export interface Catalog {
  $schema?: string;
  components: Component[];
}

/**
 * A k3d cluster. The k3s image is not a field: it resolves from the
 * `versions.images.k3s` pin, so one pin owns it.
 */
export interface K3dCluster {
  /** Cluster name; the kube context must be `k3d-<clusterName>`. */
  clusterName: string;
  /** Service ClusterIP range; an in-cluster registry address must lie inside it. */
  serviceCidr: string;
  /** Host ports published through the k3d load balancer. */
  ports: K3dPort[];
  /** Server nodes; one when unset. */
  servers?: number;
  /** Agent nodes; none when unset. */
  agents?: number;
}

export interface K3dPort {
  /** The loopback IPv4 address the host port binds (ADR 0131). */
  hostAddress: string;
  hostPort: number;
  loadBalancerPort: number;
  /**
   * Skipped by the check that refuses `kore local up` when a host port is
   * taken (#1198). The overlay still publishes the port.
   */
  optional?: boolean;
  /** The transport the mapping publishes; TCP when unset. */
  protocol?: "tcp" | "udp";
  /**
   * The feature flag that makes this mapping real. While the flag is off the
   * mapping is not created, not compared by the drift check and not probed, so
   * a cluster created without it stays valid. Unset means always published.
   */
  featureFlag?: string;
  /**
   * True when this environment opts out of the mapping (a developer's native
   * Postgres holds the host port): it is not created, compared or probed, and
   * the rest of the platform comes up. Unset means opted in.
   */
  optOut?: boolean;
}

/**
 * What a feature flag is: a capability that retires once it soaks everywhere it
 * applies, an environment flag that chooses how an environment is built and
 * never retires, or a harness flag that only the local harness reads (ADR 0148).
 */
export type FlagKind = "feature" | "environment" | "harness";

/** One flag in the flag manifest: its kind, the environments it applies to, and its marks (ADR 0148). */
export interface FlagEntry {
  name: string;
  kind: FlagKind;
  /** The environments the flag applies to, by environment name. */
  applies: string[];
  /** An environment flag that is never retired. */
  neverRetire?: boolean;
  /** The flags that must be on in an environment before this flag may be turned on there (ADR 0148). */
  requires?: string[];
  /** Declared but not yet applicable: left out of what applies, pending a decision. */
  pending?: boolean;
  /** The environments of `applies` where the flag is not applicable in v1; it is left out of what applies there (ADR 0148). */
  notApplicable?: string[];
  /** Why the flag is not applicable, one line; the progress report prints it (ADR 0148). */
  reason?: string;
}

/** The flag manifest, `infra/catalog/flags.yaml` (ADR 0148). */
export interface FlagManifest {
  $schema?: string;
  flags: FlagEntry[];
}

/** A Gateway the environment names: its object, its namespace and the port it listens on. */
export interface GatewayRef {
  namespace: string;
  name: string;
  port: number;
}

/** A Gateway entry in gateways: the Gateway and the certificate issuer it uses (chosen per Gateway, never per app). */
export interface GatewayEntry extends GatewayRef {
  issuer: string;
}

/** The typed backup target an overlay declares, with its endpoint, bucket and credentials reference (ADR 0155). */
export interface BackupTargetDeclaration {
  /** The endpoint's origin over https, for example https://s3.example.com. */
  endpoint: string;
  bucket: string;
  region: string;
  /** Path-style addresses the bucket in the path; otherwise in the host name. */
  pathStyle: boolean;
  /** An optional repository path to a PEM bundle the endpoint's certificate chains to. */
  caBundle?: string;
  /** The name of the platform secret that holds the write-only credential. */
  credentials: { secret: string };
  /** `interim` stays on the box until an off-host target exists; `off-host` must lie outside it. */
  kind: "interim" | "off-host";
}

/**
 * The two gate facts the external Gateway check reads (ADR 0155): the overlay's target
 * kind, and for each service of the environment whether it has data. Rendered into a
 * ConfigMap only while database-backups is on.
 */
export interface BackupFacts {
  targetKind: BackupTargetDeclaration["kind"];
  services: Record<string, { hasData: boolean }>;
}

/** The backup declaration of an overlay: the target, the retention and the daily schedule (ADR 0155). */
export interface BackupDeclaration {
  target: BackupTargetDeclaration;
  /** The newest daily backups kept per database and per snapshot; ADR 0155 fixes it at 14. */
  retention: { daily: number };
  /** The daily time the job runs, `HH:MM` in UTC. */
  schedule: string;
}

export interface Environment {
  $schema?: string;
  name: string;
  provider: "k3d" | "managed";
  kubeContext: string;
  /**
   * How many nodes the environment runs. Unset reads as one (ADR 0152), so
   * every existing overlay, local included, keeps its meaning. Read it through
   * `nodeCount`.
   */
  nodeCount?: number;
  /**
   * The share of the one-node budget that app quotas may commit, from 0 to 1.
   * Unset reads as 0.8 (ADR 0152). Read it through `committedFraction`.
   */
  committedFraction?: number;
  /**
   * Cluster settings of a managed environment. A k3d overlay declares `k3d`
   * instead and validation rejects this block there. Read it through
   * `managedCluster`.
   */
  cluster?: {
    profile: string;
    kubernetesVersion: string;
    driver: string;
    containerRuntime: string;
    cpus: number;
    memoryMB: number;
    diskSize: string;
    /** Service ClusterIP range of the cluster; an in-cluster registry address must lie inside it. */
    serviceCidr?: string;
    /**
     * The kubelet's measured reserves and memory eviction floor (ADR 0152).
     * Absent until the vps measurement records them; a budget with an absent
     * reserve is not judged.
     */
    kubelet?: {
      kubeReserved?: { cpu?: string; memory?: string };
      systemReserved?: { cpu?: string; memory?: string };
      /** Every eviction signal the node enforces; the role writes them together (ADR 0152). */
      evictionHard?: {
        memory?: string;
        nodefsAvailable?: string;
        nodefsInodesFree?: string;
        imagefsAvailable?: string;
        imagefsInodesFree?: string;
      };
      /** Image garbage collection: start above the high percent, stop at the low one. */
      imageGCHighThresholdPercent?: number;
      imageGCLowThresholdPercent?: number;
      /** Graceful node shutdown: the whole period, and the part kept for critical pods. */
      shutdownGracePeriod?: string;
      shutdownGracePeriodCriticalPods?: string;
    };
    /**
     * The disk the platform keeps back from `diskSize` for the kubelet and the
     * node's own use, a size in GiB such as `20g`. Absent until measured.
     */
    diskReserve?: string;
  };
  /** The k3d cluster; required when provider is k3d, rejected otherwise. */
  k3d?: K3dCluster;
  /** The one registry address (host[:port]) every consumer derives from. */
  registry: { address: string };
  /**
   * Repository prefix (host included) of the signed platform image mirror. When
   * set, every approved platform image is rewritten to `<prefix>/<name>` by the
   * environment's values overlays and admitted by the image policy (ADR 0044).
   */
  platformMirror?: string;
  /**
   * How the running-image inventory treats an image that is not an approved
   * internal digest (ADR 0056). `audit` (the default) reports; `enforce` fails
   * bootstrap and keeps the application admission gate closed.
   */
  imageInventory?: "audit" | "enforce";
  /**
   * Mode of the policy-exemption check, `audit` or `enforce`; unset reads as
   * `audit`. Accepted and validated now; the exemption check that consumes it
   * is a later ticket under #613.
   */
  exemptionCheck?: "audit" | "enforce";
  /**
   * Platform namespaces exempt from the Policy Controller enrollment check,
   * each with its reason (ADR 0056). Their images are still inventoried.
   * Validation rejects a namespace the catalog does not manage.
   */
  enrollmentExemptions?: Record<string, string>;
  /**
   * API groups whose CRDs the environment's provider ships (k3s installs
   * `k3s.cattle.io` and `helm.cattle.io`), each with its reason (ADR 0088).
   * The CRD ownership status counts them as owned by the provider, not Kore.
   * Validation rejects a group a catalog component also owns.
   */
  providerOwnedCRDGroups?: Record<string, string>;
  /**
   * Feature flags: flag name to boolean, off unless set true (ADR 0077). Read
   * by the CLI and passed into local chart values as `features.<name>`.
   */
  features?: Record<string, boolean>;
  /**
   * The backup declaration: the typed target the scheduled backup job writes
   * to, its retention and its daily schedule (ADR 0155). Unset on an overlay
   * that declares no backups; the backup flags then must be off.
   */
  backup?: BackupDeclaration;
  /**
   * Where the platform's default alerts email (plan 15 step 6). Unset until the
   * owner names an address; then the alerts have no contact point. SMTP
   * credentials never live here (ADR 0034): `kore secrets smtp` streams them.
   */
  alertEmail?: {
    addresses?: string[];
    smtp?: { host?: string; port?: number; from?: string };
  };
  /**
   * The platform's one name field: the platform domain and the platform
   * organization's identifier. Every chart's copy of the domain, the Gateway's
   * hostname and the delivery path's value derive from the domain. The
   * identifier builds the platform organization's wildcard hostname, the
   * registry hostname and the host DNS check's `<organizationId>.<domain>`,
   * and, behind their flags, the shared Gateway's route domain, the
   * Organization zone default and the database routes; the platform
   * Organization resource's name and the golden-path load test's hostname
   * still use the literal `platform` (ADR 0042).
   */
  platform: {
    domain: string;
    organizationId: string;
    /**
     * The domain the internal Gateway's names live under (ADR 0042 expand step).
     * Unset, it is the platform domain. With gateways.external declared it is
     * required and must be `internal.<domain>`.
     */
    internalDomain?: string;
  };
  /**
   * The single Gateway field, still accepted beside gateways.internal (the
   * expand step). Read through internalGateway, never directly.
   */
  gateway?: GatewayRef;
  /**
   * The environment's Gateways (the expand step of the internal and external
   * Gateway split). Once declared, internal is required; external is optional
   * and carries the public HTTPS routes.
   */
  gateways?: { internal?: GatewayEntry; external?: GatewayEntry };
  secrets: { storeName: string; sourceNamespace: string };
  telemetry: { otlpEndpoint: string };
  componentValues?: Record<string, string[]>;
  /**
   * A manifest component's own source directory in this environment, used in
   * place of the catalog `source` (ADR 0044): Function packages are not Helm
   * values, so a managed environment keeps its own copy with mirror references.
   */
  componentSources?: Record<string, string>;
}

/**
 * Machine-readable upstream provenance: the exact keyless signer the release
 * workflow verifies before mirroring, or an explicit statement that upstream
 * publishes no signature.
 */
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

/**
 * A platform image the release mirror may copy: approved, but not a seed, so
 * it is deployed only after the verifier runs. `name` is its mirror path.
 */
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

/** One prerequisite the application admission gate waits for (ADR 0067). */
export interface ReadinessRequirement {
  name: string;
  /** The plan step (7 to 11) whose contract this prerequisite serves. */
  step: number;
  capability: ReadinessCapability;
  /** Catalog components that must be installed and ready. */
  components?: string[];
  /** Platform-wide status checks (not components) that must be ready. */
  platformChecks?: string[];
}

export interface ReadinessManifest {
  $schema?: string;
  version: 1;
  requirements: ReadinessRequirement[];
}

/** The kore-golden-path-delivery chart's values (infra/charts/golden-path-delivery). */
export interface GoldenPathDeliveryValues {
  repoURL: string;
  revision: string;
  environment: string;
  templateImages: Record<string, { image: string; digest: string }>;
  ingress: { platformDomain: string; gatewayClassName: string };
  /** True while platform-shared-gateway is on: the sync labels the app namespaces it creates (ADR 0133). */
  sharedGateway?: boolean;
  /** True while golden-path-template-admission is on: the sync labels the app namespaces it creates for policy.sigstore.dev/include (ADR 0181). */
  templateAdmission?: boolean;
  /** Set only while golden-path-safety-defaults is on: the sync sets safetyDefaults on each workload (ADR 0154). */
  safetyDefaults?: boolean;
  /** Set only while golden-path-service-identity is on: the sync sets serviceIdentity on each workload, so it renders its Service, ServiceAccount and pod-spec identity (issue 1551). */
  serviceIdentity?: boolean;
  /** Set only while app-delivery is on: each Application takes its service's release file as an optional values file, so the workload deploys the release's digest (ADR 0166, ADR 0172). */
  appDelivery?: boolean;
  autoscaling?: boolean;
  /** True while platform-portal, platform-organization-service-apis and platform-argocd-delivery are all on: the sync also applies the Service records (ADR 0166). */
  serviceRecords?: boolean;
  /** Set only while golden-path-signin is on: the platform realm's OIDC issuer each Service's workload signs in against (issue 1746). */
  signin?: { issuerUri: string } | undefined;
}

export interface Repository {
  root: string;
  versions: Versions;
  seeds: SeedManifest;
  readiness: ReadinessManifest;
  approved: ApprovedImageManifest;
  catalog: Catalog;
  environment: Environment;
  /** The flag manifest: every flag an overlay may list, with its kind and environments (ADR 0148). */
  flags: FlagManifest;
  /** Parsed environment overlay of the kore-image-policy component. */
  imageTrustValues?: Record<string, unknown> | undefined;
  /**
   * The k3s release the vps host role pins (ADR 0141), loaded for the host
   * environment only; validation checks it against the overlay's Kubernetes
   * version.
   */
  k3sHostPin?: string | undefined;
  /**
   * Parsed environment overlays of the components that receive the registry
   * address as a platform value; validation rejects hardcoded registry values.
   */
  registryComponentValues?: Record<string, Record<string, unknown>> | undefined;
  /**
   * The kore-config-delivery chart's values, composed from the chart lock and
   * the catalog by `platform up` before it touches the cluster (ADR 0043).
   */
  chartDelivery?: ChartDeliveryValues | undefined;
  /**
   * The kore-golden-path-delivery chart's values, composed from the template
   * lock, the checked-out commit and the environment by `platform up` before it
   * touches the cluster (ADR 0043).
   */
  goldenPathDelivery?: GoldenPathDeliveryValues | undefined;
  /** Composed from the git origin while suborg-delivery-project is on (issue 1553): the Kore repository URL each suborg AppProject admits as its source. */
  suborgDelivery?: { repoURL: string } | undefined;
  /**
   * The age recipients `.sops.yaml` names for this environment's secrets, read
   * by `loadRepository`; undefined when the file has no creation rule for it
   * (ADR 0155). Checked only when the overlay declares a backup target.
   */
  sopsRecipients?: string[] | undefined;
  /**
   * The Service names the registrations in git declare, sorted; set by
   * `loadRepository` whatever the flags are. Every consumer reads the registered
   * Services from here (plan 15, #1235).
   */
  registeredServices?: readonly string[] | undefined;
  /**
   * The gate facts for the external Gateway check, loaded only while database-backups
   * is on and a backup target is declared (ADR 0155); undefined otherwise.
   */
  backupFacts?: BackupFacts | undefined;
  /**
   * The suborg names the Organization records of the environment give, in name
   * order, each a record that passes the checks; set by `loadRepository` whatever
   * the flags are. The acme-dns01 flag renders a wildcard pair for each (ADR 0161).
   */
  suborgs?: readonly string[] | undefined;
  /**
   * The foreign names the service records claim on the external Gateway, sorted; set by
   * `loadRepository` while acme-dns01 is on and empty otherwise. Each gets its own
   * HTTP-01 Certificate, never a wildcard (ADR 0157, issue 1678).
   */
  foreignNames?: readonly string[] | undefined;
  /**
   * The app records' images while suborg-image-policy is on (issue 1556): each
   * record with a release digest, read by `loadRepository` only while the flag is
   * on. The image-policy chart renders one enforce policy per entry.
   */
  applicationImages?: readonly ApplicationImage[] | undefined;
  /** Findings that warn without failing validation; set by `loadRepository`. */
  warnings?: string[] | undefined;
}

/** One app record's application images (issue 1556): its release digests, bound to its repository. */
export interface ApplicationImage {
  /** The service name, the record's file stem. */
  service: string;
  /** The spec file, as a repository path, for the messages. */
  file: string;
  /** The spec's repository, github.com/<owner>/<name>; absent when the spec names none. */
  repository?: string | undefined;
  /** The release digests, frontend first. */
  digests: string[];
}
