---
status: active
summary: North star for Kore as a multi-tenant business and developer platform that hosts every app by organization, with static frontends, small backends for frontend, org-scoped data services and telemetry, and Backstage and Argo CD out of the box.
last-verified: 2026-11-15
---

# Platform Vision Board

This is where Kore is going and why. It is not a plan: it sets direction for the
plans in [`infra/plans`](../infra/plans) and names the decisions they still need
to make. [`AGENTS.md`](../AGENTS.md) still sets the rules, and a decision
counts only once an ADR in [`docs/decisions`](decisions) records it.

An HTML rendering of this board lives in [`vision.html`](vision.html). This
Markdown file is the source; update both together.

## North Star

> **Kore is the one place an organization goes to run its software.** Register
> a service and get an HTTPS address, a backend that keeps secrets, the data stores
> it needs, identity, telemetry, a developer portal, delivery from git, and a clear view of its health, all scoped to the
> organization, with no need to know Kubernetes or a cloud provider.

## The Board

| Pillar                                           | What it means                                                                                                                                                                                                            | Builds on                                                                                                                                                                                                                                                           |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **One home for every app**                       | Nothing is a one-off: services follow one contract, and the platform components outside it are a listed, recorded set.                                                                                                   | [Plan 1](../infra/plans/1-initialize.md), [ADR 0002](decisions/0002-tool-responsibility-boundaries.md)                                                                                                                                                              |
| **Static frontends, small backends**             | Frontends are static builds hosted anywhere static. Each one gets a small, stateless backend for frontend (BFF) that holds its secrets and scales horizontally.                                                          | [ADR 0009](domains/secrets/decisions/0009-encrypted-secrets-through-external-secrets.md), [ADR 0006](decisions/0006-istio-ambient-gateway-api.md)                                                                                                                   |
| **Driven by an API**                             | A bare install sets up only the platform apps that enable multi-tenancy. Everything else goes through the Kore API and its data, not only a CLI.                                                                         | New: Kore API. Chosen 2026-12-12, ADR to write.                                                                                                                                                                                                                     |
| **Organizations are tenants**                    | An organization is one tenant. It can hold sub-organizations (an umbrella of companies), and each one hosts its own services under its own domains.                                                                      | New: tenancy API                                                                                                                                                                                                                                                    |
| **Every dependency, scoped to the organization** | Object storage, a durable message bus, document, relational, and key-value stores are claims against platform APIs, isolated by organization.                                                                            | [ADR 0008](domains/data-services/decisions/0008-crossplane-postgresql-platform-api.md), [ADR 0003](decisions/0003-separate-claims-and-retain-data.md)                                                                                                               |
| **A developer portal out of the box**            | Every tenant gets its own Backstage, Argo CD, and Keycloak (the platform Keycloak first, tenant Keycloaks later), wired to the tenancy model: each organization sees its own catalog and delivers its services from git. | New: portal, GitOps delivery                                                                                                                                                                                                                                        |
| **Business and developer platform**              | Business users manage companies, members, domains, and usage. Developers ship, observe, and operate services. Both views read the same model.                                                                            | New: human identity, usage                                                                                                                                                                                                                                          |
| **Observed from the first request**              | Logs, metrics, and traces from every service, data store, and platform component reach org-scoped backends with no setup. Dashboards and alerts come with each service.                                                  | [ADR 0010](domains/telemetry/decisions/0010-opentelemetry-collector-ingestion.md), [ADR 0019](domains/telemetry/decisions/0019-telemetry-pipeline-wiring.md)                                                                                                        |
| **Secure and verified by default**               | Signed digests only, mesh identity, mutual TLS, policy, and encrypted secrets come with every service. A tenant cannot opt out.                                                                                          | [ADR 0005](domains/images/decisions/0005-release-automation-signed-image-trust.md), [ADR 0007](domains/identity/decisions/0007-workload-identity-and-layered-authorization.md), [ADR 0017](domains/policy/decisions/0017-gatekeeper-policy-families-audit-first.md) |
| **Provider-neutral, local first**                | A service moves from the local k3d cluster to a managed cloud by changing environment configuration, never service code.                                                                                                 | [ADR 0012](decisions/0012-environment-overlays-hold-provider-specifics.md)                                                                                                                                                                                          |

## Who It Serves

| Persona                | Wants                                                                    | Sees                                                         |
| ---------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------ |
| **Platform operator**  | One platform for everything, upgraded deliberately, safe to rebuild.     | Every tenant, platform health, capacity, pinned versions.    |
| **Organization admin** | Create companies, invite people, own domains, see what everything costs. | Their organization tree, members, services, usage, audit.    |
| **Developer**          | Go from code to an HTTPS address in minutes, then observe and fix it.    | The services they own: deploys, logs, traces, secrets, data. |
| **End user**           | A fast site that keeps their data safe.                                  | A static frontend and the BFF behind it.                     |

## Tenancy Model

An **organization** is a tenant. Organizations nest: a root organization (the
tenant) holds sub-organizations, such as the companies under an umbrella, and
sub-organizations may hold their own. A **service** is a hosted app owned by
exactly one organization. A service runs in one or more **environments**.

```mermaid
graph TD
  T["Organization: Acme Holdings (tenant root)"]
  T --> A["Sub-org: Acme Retail"]
  T --> B["Sub-org: Acme Logistics"]
  A --> A1["Service: storefront"]
  A --> A2["Service: loyalty"]
  B --> B1["Service: tracking"]
  B --> B2["Sub-org: Acme Freight EU"]
  B2 --> B21["Service: customs"]
  A1 --> F["Frontend (static)"]
  A1 --> BFF["BFF (stateless, autoscaled)"]
  A1 --> DB["PostgreSQL claim"]
```

Rules the model keeps:

- **The tenant root is the isolation boundary.** Tenants share one cluster and
  are isolated per service environment namespace by mesh, network policy,
  quotas, and admission
  ([ADR 0037](domains/suborgs/decisions/0037-tenant-isolation-by-namespace.md)).
- **Sharing is an owner's grant.** Within a tenant, a service is shared only
  when its owner grants it, and a parent can block grants in its subtree. Only
  an operator grants across tenants
  ([ADR 0039](domains/suborgs/decisions/0039-service-sharing-by-owner-grant.md)).
- **Policy flows down and only tightens.** A sub-organization inherits members,
  quotas, allowed domains, and policy from its parent, and can narrow them but
  never widen them.
- **One owner per service.** Each service belongs to exactly one organization,
  and moving it is an explicit operation, which matches the one-owner rule in
  AGENTS.md.
- **The hierarchy is data, not cluster topology.** Organizations nest at most
  four levels below the tenant root. Kubernetes stays flat: each service
  environment gets its own namespace with a tenant label and an organization
  label, and the controller resolves ancestry from the model, so reorganizing
  companies never means moving workloads
  ([ADR 0038](domains/suborgs/decisions/0038-organization-hierarchy-depth-and-labels.md)).

How it maps onto what Kore already does:

| Concept      | Platform API (proposed)                                                                                            | Composes into                                                                                                                                                                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Organization | `Organization.platform.kore.dev`, with a `parent` field and its domains                                            | RBAC groups, ResourceQuota and LimitRange defaults, delegated zones, a default zone, and a service base, Gatekeeper parameters                                                                                                                                                                                  |
| Service      | `Service.platform.kore.dev`, owned by one organization, with its hostnames                                         | A namespace per environment with ambient enrollment and image admission ([ADR 0025](domains/mesh-security/decisions/0025-application-namespace-ambient-enrollment.md), [ADR 0032](domains/images/decisions/0032-application-namespace-image-admission.md)); routes, certificates, and DNS records for its hosts |
| Capability   | Data claims such as `PostgreSQLInstance`, and the other [data services](#data-services-scoped-to-the-organization) | Unchanged: services claim capabilities, and environments choose the implementation                                                                                                                                                                                                                              |

These follow the pattern of the PostgreSQL API ([ADR
0008](domains/data-services/decisions/0008-crossplane-postgresql-platform-api.md)): a portable
Crossplane API that controllers reconcile. Kore coordinates it and never
reconciles it itself.

## Control Plane: The Kore API Is the Way In

_Chosen 2026-12-12, ADR to write._ A bare install sets up only the platform apps that enable
multi-tenancy. Everything after that goes through the Kore API and the data
behind it. A CLI is one client of the API, not the only way in.

```mermaid
graph LR
  C["Console, CLI, agents"] --> API["Kore API"]
  API --> DB[("Database: the source of truth")]
  API -->|"renders custom resources"| S["Rendered store per tenant, no hand edits"]
  S -->|"sync: a diff and a revert per change"| A["Argo CD"]
  A --> K["Cluster: one namespace per service"]
```

- **A database is the source of truth.** A database behind the API holds the
  desired state. The API renders the Kubernetes custom resources from it, and
  tenant YAML is no longer committed. _Chosen 2026-12-12, ADR to write._
- **Rendered YAML goes to a store nobody edits by hand.** The API writes the
  rendered YAML to a store per tenant, and Argo CD syncs it, so each change
  has a diff and a revert. _Chosen 2026-12-12, ADR to write._
- **Namespaces first, virtual clusters later.** Tenants are isolated by
  namespace first. Virtual clusters come later, as an upsell or for hosting.
  _Chosen 2026-12-12, ADR to write._
- **kubectl is break-glass only.** It is for `get`, `logs`, `exec` and
  `port-forward`. Auditing every kubectl session is suggested, not decided.
  _Chosen 2026-12-12, ADR to write._

### Access Model: Products, Teams, and Users

_Chosen 2026-12-12, ADR to write._ The access model lives in the API, and the API can render it as custom
resources.

```mermaid
graph TD
  P["Product"] -->|"groups"| S1["Service: checkout"]
  P -->|"groups"| S2["Service: catalog"]
  T["Team"] -->|"owns"| S1
  U["User"] -->|"belongs to or owns"| T
  U -->|"belongs to or owns"| P
  S1 --> N["Namespace, labelled with product and team"]
```

| Object  | What it is                                        | Who gets access                                 |
| ------- | ------------------------------------------------- | ----------------------------------------------- |
| Product | A group of services                               | The users who belong to the product or own it   |
| Team    | The owner of services                             | The users who belong to the team or own it      |
| User    | A person who belongs to teams and products        | Only what their products and teams give them    |
| Service | One namespace, labelled with its product and team | The users of its product and of its owning team |

Rules the model keeps:

- **Access comes from membership.** A user's access comes from the products
  and teams the user belongs to or owns.
- **One namespace per service.** Each service gets one namespace, labelled
  with its product and its team.
- **No access means nothing to see.** A user without access cannot see the
  namespace or anything attached to it: logs, metrics, databases, domains.
- **The API hides what Kubernetes cannot.** Kubernetes cannot filter a
  namespace list, so the API, the console and a kubectl filtering proxy hide
  the namespaces a user has no access to. capsule-proxy is one example of such
  a proxy; no proxy is picked yet.

## Domains and Hosts

Organizations bring their own domains by delegating a zone to the platform's
DNS, and services are subdomains inside those zones
([ADR 0042](domains/names-certificates/decisions/0042-organization-domains-by-delegation.md)). With
`apps.example.com` delegated and chosen as the service base, a service named
`auth` is served at `auth.apps.example.com`.

| Host                               | Owner                  | Comes from                                   |
| ---------------------------------- | ---------------------- | -------------------------------------------- |
| `apps.example.com`                 | Organization Corekraft | A zone delegated to the platform's DNS       |
| `auth.apps.example.com`            | Service `auth`         | Default host: service name, then base        |
| `login.apps.example.com`           | Service `auth`         | An extra host inside the organization's zone |
| `auth.corekraft.<platform domain>` | Service `auth`         | The organization's default zone              |
| `tracking.apps.acme-freight.eu`    | Service `tracking`     | A sub-organization's own zone, another TLD   |

- **Domains come by delegation.** An organization delegates a whole domain,
  such as `example.com`, or a subdomain, such as `apps.example.com`, to the
  platform's DNS with NS records. A working delegation is the proof of
  control, and the platform then writes every record itself.
- **Any organization, any TLD.** Companies under one umbrella often use
  unrelated domains, so an organization at any level may delegate zones under
  any TLD. A parent may restrict which domains its subtree uses; it does not
  require them to sit under its own.
- **Services are subdomains.** Each organization names a service base inside
  one of its zones, and a service gets `<service>.<base>` by default. Other
  hosts are allowed only inside the organization's own zones. Serving a
  domain's apex means delegating the whole domain.
- **One owner per hostname.** A hostname belongs to exactly one service, inside
  its organization's zones. Admission rejects any other host, so one tenant can
  never claim another tenant's name.
- **One default zone per organization.** Before delegating anything, every
  organization gets `<organization>.<platform domain>`. The platform domain is
  a per-environment setting, separate from any organization's domain and still
  to be chosen; locally it is `kore.internal`, the former alias `kore.local` was removed (ADR 0176). It goes on the Public Suffix List,
  as `github.io` does, before outside tenants arrive, so browsers treat each
  organization as its own site.
- **A lapsed delegation has a grace period.** No new routes are admitted, the
  organization is alerted, existing hosts keep serving for seven days, and then
  their routes are removed.
- **Host-only cookies.** Every service under `example.com` shares one site. A
  BFF sets host-only cookies and never `Domain=example.com`, which would send
  its session to every other service under the domain.

Upstream controllers deliver it, and Kore coordinates them:

- **Delegation check.** The `Organization` API checks each zone's NS records
  through a Crossplane function, as the PostgreSQL API composes today.
- **DNS records.** ExternalDNS writes records inside delegated zones, in the
  DNS provider the environment names
  ([ADR 0012](decisions/0012-environment-overlays-hold-provider-specifics.md));
  locally, hosts resolve the way `kore.internal` does.
- **Routing.** Each service's `HTTPRoute` lists its hostnames, and the Gateway
  accepts them ([ADR 0006](decisions/0006-istio-ambient-gateway-api.md)).
- **Certificates.** cert-manager issues certificates for each zone, including
  DNS-01 wildcards, and locally from the local issuer
  ([ADR 0013](domains/names-certificates/decisions/0013-local-tls-before-gateway.md)). A wildcard such as
  `*.apps.example.com` covers one label only, so `api.auth.apps.example.com`
  needs its own certificate.
- **Ownership policy.** A Gatekeeper constraint checks every hostname against
  the organization's zones, starting in audit mode
  ([ADR 0017](domains/policy/decisions/0017-gatekeeper-policy-families-audit-first.md)).

## The Golden Path: Frontend, BFF, Data

Every service starts from the same shape. Teams can leave it, but the escape
hatch has to be recorded.

```mermaid
graph LR
  U["Browser"] -->|"HTTPS, same site"| G["Gateway"]
  G -->|"/"| FE["Static frontend: signed image in the cluster"]
  G -->|"/api"| BFF["BFF pods 1..N (HPA)"]
  BFF -->|"mTLS, workload identity"| SVC["Internal services"]
  BFF --> PG["Data claims: PostgreSQL, object store, Kafka, document, key-value"]
  BFF -.->|"ExternalSecret"| SEC["Secrets"]
  BFF -.->|"OTLP"| OTEL["Collector"]
```

### Static Frontend

- **In the cluster, as a signed image.** Each frontend release is an image
  built from a pinned static-server base with the build inside it, signed and
  deployed by digest. GitHub Pages or object storage is a per-service escape
  hatch whose files sit outside signature admission
  ([ADR 0045](domains/golden-path/decisions/0045-static-frontends-as-signed-images.md)).
- **Same site as its BFF.** The browser should reach the frontend and its BFF
  on one site, for example `auth.apps.example.com` and
  `auth.apps.example.com/api` through the Gateway, or
  `api.auth.apps.example.com` when the frontend is hosted elsewhere, such as
  GitHub Pages pointed at the service host by a CNAME record. The BFF can then
  hold the session in an `HttpOnly`, `SameSite` cookie and keep tokens out of
  the browser. Splitting across unrelated sites, such as `*.github.io` and a
  platform domain, turns that cookie into a third-party cookie and breaks it.
- No secrets in the frontend, ever. Anything secret goes through the BFF.

### Backend for Frontend

- **Small and stateless.** The BFF keeps no local state: sessions live in an
  encrypted cookie or a shared store, so any replica can serve any request and
  the HorizontalPodAutoscaler can add and remove pods freely.
- **Hides secrets and upstreams.** It holds API keys and client credentials
  (delivered as ExternalSecrets), handles the OAuth token exchange so the
  browser never sees tokens, and gathers downstream calls into the shape the
  page needs.
- **Fast to start, cheap to run.** Scale-out only helps if a new pod is ready
  in seconds. Target budgets, to confirm with measurements:

  | Budget               | Target         |
  | -------------------- | -------------- |
  | Startup to readiness | under 1 second |
  | Memory per replica   | under 256 MiB  |
  | Image size           | under 150 MB   |

  The template records measured startup with the agent and cache. Until it
  meets the budget, autoscaling starts earlier and keeps at least two replicas.

- **Kotlin on Spring Boot, built with Jib.** The template builds its image with
  Jib: no Dockerfile and no Docker daemon, reproducible layers, and the image
  digest written to a file that the sign and deploy-by-digest steps use
  directly. `kore` runs the template's Jib task instead of a Docker build for
  these services, which refines
  [ADR 0015](domains/images/decisions/0015-local-signed-image-delivery.md). The base image is
  pinned by digest.
- **The OpenTelemetry Java agent is baked in.** Jib adds the agent jar to the
  image and starts the JVM with `-javaagent`, so instrumentation is part of the
  signed digest rather than injected at admission. The agent is pinned by exact
  version and checksum, like every other dependency.
- **The JVM with the agent, started from a build-time cache.** The BFF always
  runs on the GraalVM JDK as a JVM, where the agent works. The build runs the
  application once as a training run, with the same JDK, flags, and agent and
  no secrets, and bakes the resulting JDK AOT cache into the image beside
  Spring's ahead-of-time processing, so every pod starts from it
  ([ADR 0046](domains/golden-path/decisions/0046-bff-jvm-with-agent-and-aot-cache.md)).
- **Native image is an exception.** The agent cannot run inside a GraalVM
  native image, so a native build, with the OpenTelemetry Spring Boot starter
  instead, is allowed only as a recorded exception.
- **The contract stays language-neutral.** The platform asks only for a signed
  image, health and readiness endpoints, OTLP telemetry, resource requests,
  and a dedicated ServiceAccount. The existing Node reference app keeps
  satisfying the same contract.
- **Autoscaling from chart values.** metrics-server comes first, as a catalog
  Helm release. The workload chart creates a CPU-based HorizontalPodAutoscaler
  with at least two replicas and a disruption budget, and leaves the replica
  count out so Helm and Argo CD never fight it. KEDA follows for request-rate
  scaling; BFFs do not scale to zero
  ([ADR 0047](domains/golden-path/decisions/0047-autoscaling-metrics-server-then-keda.md)).

### Data and Capabilities

A service claims what it needs through stable platform APIs, as the next
section describes. It keeps those claims as a release separate from its
workload, and its data is retained by default
([ADR 0003](decisions/0003-separate-claims-and-retain-data.md)).

## Data Services, Scoped to the Organization

Every dependency a service needs is a claim against a platform API, owned by
the service and scoped to its organization. The service receives a connection
Secret and speaks the standard protocol; the environment picks the
implementation, as the PostgreSQL API already does
([ADR 0008](domains/data-services/decisions/0008-crossplane-postgresql-platform-api.md)). The local
implementations are decided in
[ADR 0049](domains/data-services/decisions/0049-data-store-implementations.md).

| Capability          | Contract the app sees                     | Local implementation                                    | Managed substitutes                                        | Default tenancy                                               |
| ------------------- | ----------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------- |
| Relational store    | PostgreSQL protocol, `PostgreSQLInstance` | CloudNativePG (exists)                                  | Amazon RDS, Cloud SQL, Azure Database for PostgreSQL       | One instance per claim                                        |
| Object store        | S3 API, a bucket claim                    | SeaweedFS                                               | Amazon S3, Google Cloud Storage, Cloudflare R2             | A bucket per claim in a shared store, with a service policy   |
| Durable message bus | Kafka protocol, topic and user claims     | Strimzi                                                 | Amazon MSK, Confluent Cloud                                | A shared cluster; topics and ACLs prefixed by org and service |
| Document store      | MongoDB wire protocol, a database claim   | FerretDB on CloudNativePG with the DocumentDB extension | MongoDB Atlas, Amazon DocumentDB                           | One instance per claim                                        |
| Key-value store     | Redis protocol, a cache or store claim    | Valkey                                                  | Amazon ElastiCache, Google Memorystore (both offer Valkey) | One instance per claim                                        |

Rules every data service keeps:

- **Scoped by organization.** Every claim names its service, and through it its
  organization. Credentials are per service, arrive as a Secret in the
  service's namespace, and reach only that service's resources.
- **Sharing is a grant.** Another service in the same organization can read a
  topic or bucket once its owner grants it. Another tenant never can unless an
  operator grants it.
- **Quotas per organization.** The number of claims, storage, and throughput
  are limited per organization, inherited down the tree, and only tightened.
- **Shared and dedicated tiers.** Kafka and the object store are shared per
  environment and partitioned with their own access control, such as Kafka
  prefix ACLs and quotas or bucket policies. A tenant root can get its own
  Kafka cluster or object store when its administrators request it and an
  operator approves
  ([ADR 0048](domains/data-services/decisions/0048-data-service-tenancy-tiers.md)).
- **Retained and recoverable.** Data is retained by default, and each
  capability gets export and restore, as PostgreSQL has
  ([ADR 0029](domains/data-protection/decisions/0029-local-export-and-restore.md)).
- **Open source locally.** The MongoDB server is licensed under the SSPL and
  Redis under RSALv2, SSPL, or AGPLv3, so the local implementations are open
  implementations of the same protocols, FerretDB and Valkey, and no image
  comes from Bitnami. Using upstream MongoDB or Redis instead is an exception
  that needs an ADR, as Plan 1 requires.

## Observability Out of the Box

Telemetry is part of the platform, not a step each team adds. Plan 2 Step 11
installs the pipeline: services send OTLP to the Collector, which exports to
Prometheus, Loki, and Tempo, with Grafana in front
([ADR 0010](domains/telemetry/decisions/0010-opentelemetry-collector-ingestion.md),
[ADR 0019](domains/telemetry/decisions/0019-telemetry-pipeline-wiring.md)). The vision makes it
automatic for every service and scopes it to the organization.

What a service gets without writing any instrumentation:

| Signal          | Where it comes from                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Request metrics | Gateway and mesh telemetry: request rate, errors, and latency for every route                                                                    |
| Logs            | The node agent collects container output and enriches it with service and organization                                                           |
| Traces          | agentgateway spans at the edge, each service's own agent spans, and waypoint spans only where a service needs L7 policy, joined by trace context |
| Resource use    | Kubelet and cluster metrics per service, plus HPA replica counts                                                                                 |
| Data health     | Metrics from each data service operator, such as CloudNativePG and Strimzi                                                                       |

- **The OTLP endpoint is injected.** Every service receives the Collector
  endpoint and standard resource attributes in its environment, so the Kotlin
  BFF template exports from its first deploy. On the JVM, the OpenTelemetry
  Java agent that Jib bakes into the image traces Spring, HTTP clients, JDBC,
  Kafka, and Redis clients with no code, in every BFF. Other languages export
  through the same endpoint once they emit OTLP; until then they get edge spans
  from agentgateway and metrics.
- **The platform stamps the organization.** The Collector adds tenant,
  organization, service, and environment attributes from namespace labels.
  It never trusts an organization a service reports about itself, so one tenant
  cannot write into another's telemetry.
- **Queries are scoped to the tenant.** Each tenant root gets its own Grafana,
  signed in through its Keycloak. Loki and Tempo separate tenants natively,
  Prometheus is read through a label-enforcing proxy, and Mimir replaces it
  when a tenant needs its own metric retention or limits. Within a tenant,
  dashboards are foldered per organization
  ([ADR 0050](domains/telemetry/decisions/0050-tenant-telemetry-isolation.md)).
- **Dashboards and alerts come with each service.** Every service gets a
  dashboard for request rate, errors, latency, saturation, replicas, and its
  data claims, plus default alerts. Tenant alerts run in the tenant's Grafana
  with contact points from the `Organization` resource; Alertmanager serves
  only platform alerts
  ([ADR 0051](domains/telemetry/decisions/0051-telemetry-retention-and-alerting.md)).
- **Bounded per tenant.** Cardinality stays bounded by the attribute allowlist
  in ADR 0019. Logs keep 14 days and traces 7 days by default, overridable per
  tenant with ingestion limits; metrics keep one platform retention until
  Mimir. Telemetry volume counts toward usage.
- **Platform components too.** Backstage, Argo CD, the data operators, and the
  Collectors themselves report into the platform organization's view, so
  operators watch the platform with the same tools tenants use.

### Forensic Archive

Beside the hot tier, every log record and every span is kept as evidence
([ADR 0053](domains/telemetry/decisions/0053-forensic-telemetry-archive.md)).

| Tier     | Holds                                                               | Kept for                           | Searched by                                |
| -------- | ------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------ |
| Hot      | Metrics, logs, and traces in Prometheus, Loki, Tempo                | Days: 14 for logs, 7 for traces    | Dashboards, alerts, and debugging          |
| Forensic | Every log record and span, unsampled, with full body and attributes | Per tenant, years, with legal hold | Full text over every message and attribute |

- **Written twice through a durable buffer.** The Collector buffers to disk and
  sends everything to the hot tier and, through a Kafka topic per tenant, to
  Quickwit, so an indexer outage loses nothing and the archive can be
  replayed.
- **Indexed on the object store.** Quickwit, licensed under Apache 2.0, keeps
  one index per tenant root in the object store, with every message and
  attribute searchable.
- **Nothing sampled away.** The components that emit spans (agentgateway, each
  service's own agent, and waypoints) sample every request, and the archive
  receives every span they emit even where the hot tier samples. It cannot
  hold spans no component emits.
- **Tamper-evident.** Each tenant's archive bucket uses S3 Object Lock in
  compliance mode, so no one, root included, can delete or change it before
  retention ends. Each indexed batch has a signed digest, and gaps are
  reported.
- **Private and audited.** Secrets are stripped before either tier, tenants can
  mask personal data, every archive search is logged, and operators reach a
  tenant's archive only through a logged break-glass path.
- **Deletable by key.** Each tenant's archive is encrypted with its own key, so
  destroying the key destroys the archive once no legal hold applies.

## The Portal: Backstage and Argo CD Out of the Box

Every tenant root gets its own Backstage and its own Argo CD, composed by the
`Organization` API, and the platform organization gets a pair for operators
([ADR 0041](domains/portal/decisions/0041-backstage-and-argo-cd-per-tenant.md)). Each tenant
root also gets its own Keycloak, whose groups mirror the organization tree
([ADR 0040](domains/identity/decisions/0040-keycloak-human-identity.md)). The platform
organization's Keycloak arrives in Next, so the portal has a sign-in from the
start; per-tenant Keycloaks arrive later, with Then. Organizations use Kore
through them without a terminal, and each user sees only their own
organizations.

### Backstage

- **The catalog comes from Kore's model.** Organizations become Backstage
  groups, services become components, and data claims become resources, so the
  catalog is always the org tree, never a second copy someone maintains by
  hand.
- **Software Templates are the golden path.** A template creates the
  repository from the static frontend and Kotlin BFF templates, registers the
  `Service`, and gives it its host, as a reviewed change.
- **Plugins show the running service.** The Kubernetes and Argo CD plugins show
  rollout and sync per environment, TechDocs publishes each service's docs, and
  links lead to its dashboards.
- **One per tenant, scoped by organization.** Each tenant's Backstage shows
  only that tenant, and permission policies key on the sub-organization groups
  in the token, so each user sees their part of the tree.
- **Reads clusters as the user.** The Kubernetes plugin uses the user's own
  token so Kubernetes RBAC applies. A plugin that calls another system with
  shared credentials is enabled only once it is scoped to the tenant.
- **The business view is a Kore plugin.** Organizations, members, domains, and
  usage are pages Backstage does not ship, built as a plugin on the same model.

### Argo CD

- **Delivers tenant services from git.** Tenant code and charts live in the
  tenant's own repositories. An ApplicationSet creates an Application for each
  service environment from the registrations in Kore's desired state.
- **One per tenant, namespace-scoped.** Each tenant's Argo CD can deploy only
  into that tenant's service namespaces, never into another tenant or
  cluster-scoped resources.
- **An AppProject per organization.** Each project limits which repositories
  an organization deploys from, which namespaces it deploys to, and which kinds
  of resources it may create, with RBAC keyed to the organization's group.
- **Still deploys only what was verified.** Argo CD syncs digest references,
  and image admission still rejects anything not signed by release automation
  ([ADR 0005](domains/images/decisions/0005-release-automation-signed-image-trust.md)).
- **Owns tenant workloads.** Each tenant's Argo CD owns its tenant services'
  workload releases, refining ADR 0002 and ADR 0011 for tenant workloads.
- **The platform Argo CD owns platform configuration.** `kore` keeps installing
  the bootstrap, core, and observability phases through Helm, and installs the
  platform organization's Argo CD in core. That Argo CD owns every
  configuration-phase release except the image policy, as Helm charts served
  from the platform registry over OCI, and its health gates application
  admission
  ([ADR 0043](domains/portal/decisions/0043-platform-configuration-through-argo-cd.md)).

### What Each View Shows

| Area           | Business view                                    | Developer view                                                   |
| -------------- | ------------------------------------------------ | ---------------------------------------------------------------- |
| Organizations  | Create and arrange companies; invite members     | See which organization owns what                                 |
| Services       | Catalog of every service, its owner, and its URL | Create from a Software Template; follow the Argo CD sync         |
| Environments   | Which services are live where                    | Readiness, rollout, image digest, and signer per environment     |
| Data           | What data is retained, and for whom              | Every data claim, its connection status, export and restore      |
| Secrets        | Who can manage which secrets                     | Secret names and sync status, never values                       |
| Observability  | Uptime and service-level summaries               | Dashboards, alerts, logs, metrics, and traces for their services |
| Domains        | Add and verify domains; choose the service base  | Hostnames per service, routes, certificates, and DNS status      |
| Usage and cost | Usage against quotas, per organization           | Resource and data use per service and environment                |
| Audit          | Who changed what, and when                       | Operation and sync history for their services                    |

Principles for the portal:

- **A view and a proposer, never a second source of truth.** Desired state lives
  in the repository. Backstage reads cluster and repository state, and each
  change it makes becomes a reviewed change to desired state that Argo CD or
  `kore` then applies, never a direct edit to the cluster.
- **Run like any other service.** Each tenant's Backstage and Argo CD get hosts
  under the tenant's service base, such as `backstage.apps.example.com`, a
  PostgreSQL claim, quotas, identity, policy, and telemetry like every other
  service.
- **Same model as the CLI.** `kore` and Backstage read and propose the same
  objects, so both report the same thing.

## Capability Map

What exists or is in flight today, and what the vision adds.

| Capability                                                                                                                                   | Status                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Networking, TLS, Gateway API                                                                                                                 | In [Plan 2](../infra/plans/2-implementation.md), Step 8                              |
| Workload identity, mTLS, authorization                                                                                                       | In Plan 2, Step 9                                                                    |
| Signed image trust and registry                                                                                                              | In Plan 2, Step 7                                                                    |
| Encrypted secrets via External Secrets                                                                                                       | In Plan 2, Step 8                                                                    |
| PostgreSQL platform API with retention                                                                                                       | In Plan 2, Step 10                                                                   |
| Logs, metrics, traces via OpenTelemetry                                                                                                      | In Plan 2, Step 11                                                                   |
| Org-scoped telemetry: organization attributes, per-org queries, retention                                                                    | New                                                                                  |
| Default dashboards and alerts per service, routed to the organization                                                                        | New                                                                                  |
| Forensic telemetry archive: Quickwit on the object store, fed through Kafka                                                                  | New                                                                                  |
| Kore API backed by a database that renders the Kubernetes custom resources                                                                   | New                                                                                  |
| A rendered store per tenant, synced by Argo CD, with a diff and a revert per change                                                          | New                                                                                  |
| Access model in the API: products, teams, and users                                                                                          | New                                                                                  |
| A namespace per service, labelled with product and team, hidden without access in the API, the console, and a kubectl filtering proxy        | New                                                                                  |
| Break-glass kubectl: `get`, `logs`, `exec`, `port-forward`                                                                                   | New                                                                                  |
| Tenancy API (`Organization`, `Service`)                                                                                                      | New                                                                                  |
| Quotas and per-organization limits                                                                                                           | New                                                                                  |
| Golden-path templates (static frontend, Kotlin BFF built with Jib)                                                                           | New                                                                                  |
| Static frontend hosting contract                                                                                                             | New                                                                                  |
| Horizontal autoscaling: metrics-server and HPA defaults, then KEDA                                                                           | New                                                                                  |
| Human identity and single sign-on: a Keycloak per tenant with groups per organization                                                        | New                                                                                  |
| Developer portal: a Backstage per tenant with Kore plugins                                                                                   | New                                                                                  |
| GitOps delivery of tenant services: an Argo CD per tenant                                                                                    | New, deferred in [Plan 1](../infra/plans/1-initialize.md#deferred-tooling) until now |
| Platform configuration through the platform Argo CD                                                                                          | New                                                                                  |
| Object storage (S3 API)                                                                                                                      | New                                                                                  |
| Durable message bus (Kafka)                                                                                                                  | New, deferred in Plan 1 until now                                                    |
| Document store (MongoDB protocol)                                                                                                            | New                                                                                  |
| Key-value store (Redis protocol)                                                                                                             | New                                                                                  |
| Organization scoping and quotas for every data service                                                                                       | New                                                                                  |
| Organization domains, service hostnames, and DNS automation                                                                                  | New                                                                                  |
| Usage metering per organization with OpenCost, for visibility ([ADR 0052](domains/telemetry/decisions/0052-usage-metering-with-opencost.md)) | New                                                                                  |
| Multi-cluster mesh and management                                                                                                            | Deferred in Plan 1                                                                   |

## Horizons

| Horizon     | Goal                                                                  | Done when                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Now**     | Finish the single-tenant platform in Plan 2.                          | The reference app runs end to end on a fresh profile and passes the portability checks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Next**    | A service is a first-class object, delivered from git, and it scales. | `Organization` and `Service` exist as platform APIs; Argo CD delivers a Kotlin BFF and a static frontend that reach HTTPS and scale 1→N; Backstage shows them; people are signed in through the platform Keycloak; each delivered service shows its default dashboard and alerts with no setup; alerts notify-only until thresholds are measured. The time from a merged `Service` change with a signed digest to a working HTTPS address is recorded over several runs, per stage: namespace, sync, admission, certificate, rollout, readiness; the tenant's own build is excluded, and first-ever (cold) services are reported separately from redeploys. The golden-path frontend's p95 at the Gateway is recorded with [plan 13](../infra/plans/13-agentgateway-ingress.md)'s load harness, which already reports CPU, memory, requests per second, and p95 latency. Both are baselines, not targets. Planned in [plan 15](../infra/plans/15-next-horizon.md). |
| **Then**    | Many tenants, each with its own data.                                 | Two tenants with nested sub-orgs share a cluster and cannot see or reach each other's services or data; object store, Kafka, document, and key-value claims work alongside PostgreSQL; quotas hold.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Later**   | The one stop shop.                                                    | An organization admin and a developer do their whole job in Backstage, signed in through single sign-on, from template to running service.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Someday** | Stronger isolation and a business layer.                              | A tenant can choose a dedicated virtual or physical cluster; usage turns into reports per organization.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## How We Will Know

- From a Backstage template to a working HTTPS address takes under 15 minutes,
  with no hand edits to the cluster.
- A service gets a bucket, a Kafka topic, a document store, a key-value store,
  and a PostgreSQL database by claim, and a service in another organization
  cannot reach any of them.
- Under load, a BFF scales out and back in by itself, and no request fails
  because a pod started cold.
- An organization admin sees their own tree and nothing else, and a negative
  test proves it.
- A new service shows request rate, errors, latency, and logs in its
  organization's dashboards before anyone writes instrumentation code, and
  another organization cannot query them.
- A new golden-path BFF also shows traces in those dashboards with no code.
  Services in other languages get edge spans and metrics until they emit OTLP.
- Each horizon's proof settles inside the default local Docker VM with stated
  headroom. Headroom is measured per horizon from a Now baseline, the way
  [plan 9](../infra/plans/9-k3d-local-cluster.md)'s Machine load section
  measured it. The Now baseline, recorded 2026-11-15 on a Mac with a 11956 MiB
  Docker VM over two clean runs, is about 5.9 GiB of memory used, leaving 50.7%
  of the VM free at the median (50.4% at peak); no threshold is set
  ([plan 2](../infra/plans/2-implementation.md)). If a horizon exceeds it, the platform organization's component ADRs
  ([0111](domains/portal/decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md),
  [0113](domains/identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md),
  [0043](domains/portal/decisions/0043-platform-configuration-through-argo-cd.md)) are
  revisited.
- On the golden-path service, a browser test finds no access or refresh token
  readable by script: local and session storage, non-HttpOnly cookies,
  response bodies visible to the page, URLs and redirects. Every session
  cookie is host-only, `HttpOnly`, `Secure`, and `SameSite`. It runs on the
  local HTTPS host as an opt-in live test, with a unit-level assertion on the
  template's cookie and response settings that gates commits.
- Every running workload in every tenant is deployed by signed digest, and no
  secret exists in plaintext on disk or in git.
- Moving a service between local and a managed environment changes only
  environment configuration.

## Not Goals

- **Not a CI system.** Tenants bring their own build pipeline; Kore defines the
  release contract (a signed digest) it accepts.
- **Not a cloud console.** Kore exposes a small set of platform APIs, not every
  upstream knob. Operators can still reach upstream tools directly.
- **Not hiding Kubernetes from operators.** The portal hides it from tenants;
  operators keep the full toolchain.
- **Not reimplementing controllers.** Tenancy, scaling, hosting, delivery, and
  data services are composed from upstream controllers, as the rest of Kore is.
- **Not forking Backstage or Argo CD.** Kore configures them and adds plugins;
  it does not carry patches to them.

## Decisions

Each Decision links its ADR and is labelled with that ADR's status: "Chosen,
proposed" while the ADR is proposed, and "Decided" only once it is accepted. The
numbers stay stable so earlier references still resolve. "Chosen 2026-12-12, ADR to write" marks a
decision the owner took on 2026-12-12 that no ADR records yet.

1. **Isolation tier.** Decided (ADR 0037): one shared cluster, a namespace per service
   environment, no Capsule, and vCluster as a later dedicated tier
   ([ADR 0037](domains/suborgs/decisions/0037-tenant-isolation-by-namespace.md)).
2. **Hierarchy depth.** Decided (ADR 0038): at most four levels below the tenant root,
   with tenant and organization labels on namespaces
   ([ADR 0038](domains/suborgs/decisions/0038-organization-hierarchy-depth-and-labels.md)).
3. **Sharing.** Decided (ADR 0039): owner grants within a tenant, parents can block, and
   only operators grant across tenants
   ([ADR 0039](domains/suborgs/decisions/0039-service-sharing-by-owner-grant.md)).
4. **Argo CD for platform components.** Decided (ADR 0043): `kore` keeps the early phases,
   and the platform Argo CD owns the configuration phase except the image
   policy ([ADR 0043](domains/portal/decisions/0043-platform-configuration-through-argo-cd.md)).
5. **Human identity.** Chosen, proposed (ADR 0040): a Keycloak per tenant root with one realm and
   nested groups per sub-organization, owned by the `Organization` API
   ([ADR 0040](domains/identity/decisions/0040-keycloak-human-identity.md)).
6. **Backstage tenancy.** Chosen, proposed (ADR 0041): one Backstage and one namespace-scoped Argo
   CD per tenant root, scoped inside by organization
   ([ADR 0041](domains/portal/decisions/0041-backstage-and-argo-cd-per-tenant.md)).
7. **Default static host.** Decided (ADR 0045): in the cluster as a signed image, with
   GitHub Pages or object storage as a per-service escape hatch
   ([ADR 0045](domains/golden-path/decisions/0045-static-frontends-as-signed-images.md)).
8. **BFF runtime.** Decided (ADR 0046): always the JVM with the Java agent, started from a
   build-time AOT cache; native image only by exception
   ([ADR 0046](domains/golden-path/decisions/0046-bff-jvm-with-agent-and-aot-cache.md)).
9. **Autoscaling source.** Decided (ADR 0047): metrics-server first, as a catalog Helm
   release, with autoscaling defaults in chart values; KEDA after
   ([ADR 0047](domains/golden-path/decisions/0047-autoscaling-metrics-server-then-keda.md)).
10. **Usage and cost.** Chosen, proposed (ADR 0052): OpenCost and platform counters meter usage
    per organization for visibility, rolled up the tree; enforcement stays
    with quotas and there is no billing
    ([ADR 0052](domains/telemetry/decisions/0052-usage-metering-with-opencost.md)).
11. **Domain verification and DNS.** Decided (ADR 0042): organizations at any level
    delegate zones under any TLD, services are subdomains inside them, and
    ExternalDNS writes the records
    ([ADR 0042](domains/names-certificates/decisions/0042-organization-domains-by-delegation.md)).
12. **Platform default domain.** Decided (ADR 0042): every organization gets one default
    zone under a per-environment platform domain, still to be chosen
    ([ADR 0042](domains/names-certificates/decisions/0042-organization-domains-by-delegation.md)).
13. **Data isolation tiers.** Chosen, proposed (ADR 0048): per-claim instances for PostgreSQL,
    document, and key-value stores; shared, partitioned Kafka and object store;
    dedicated stores per tenant root on request and operator approval
    ([ADR 0048](domains/data-services/decisions/0048-data-service-tenancy-tiers.md)).
14. **Data store implementations.** Chosen, proposed (ADR 0049): SeaweedFS, Strimzi, FerretDB on
    CloudNativePG, and Valkey, with no Bitnami images
    ([ADR 0049](domains/data-services/decisions/0049-data-store-implementations.md)).
15. **Telemetry isolation.** Chosen, proposed (ADR 0050): shared backends, a Grafana per tenant,
    Loki and Tempo multi-tenant, a label-enforcing proxy for Prometheus, and
    Mimir later
    ([ADR 0050](domains/telemetry/decisions/0050-tenant-telemetry-isolation.md)).
16. **Telemetry retention and alert routing.** Chosen, proposed (ADR 0051): 14 days of logs and 7
    of traces by default with per-tenant overrides, tenant alerts in the
    tenant's Grafana, and Alertmanager for platform alerts only
    ([ADR 0051](domains/telemetry/decisions/0051-telemetry-retention-and-alerting.md)).
17. **Forensic telemetry.** Chosen, proposed (ADR 0053): every log record and span kept unsampled
    in a Quickwit archive on the object store, fed through Kafka, write-once
    with signed batch digests
    ([ADR 0053](domains/telemetry/decisions/0053-forensic-telemetry-archive.md)).
18. **Driven by an API.** Chosen 2026-12-12, ADR to write: a bare install sets up only the platform apps
    that enable multi-tenancy; everything else goes through the Kore API and
    its data, not only a CLI
    ([Control Plane](#control-plane-the-kore-api-is-the-way-in)).
19. **Source of truth.** Chosen 2026-12-12, ADR to write: a database behind the API is the source of
    truth. The API renders the Kubernetes custom resources, and tenant YAML is
    no longer committed.
20. **Rendered store.** Chosen 2026-12-12, ADR to write: the API writes the rendered YAML to a store per
    tenant that nobody edits by hand, and Argo CD syncs it, with a diff and a
    revert per change.
21. **Isolation first.** Chosen 2026-12-12, ADR to write: namespace isolation first; virtual clusters
    later, as an upsell or for hosting.
22. **Access model.** Chosen 2026-12-12, ADR to write: in the API, and it can render as custom resources.
    Products group services, teams own services, and users belong to teams.
    A user's access comes from the products and teams the user belongs to or
    owns ([Access Model](#access-model-products-teams-and-users)).
23. **Namespace visibility.** Chosen 2026-12-12, ADR to write: one namespace per service, labelled with
    product and team. Without access a user cannot see the namespace or
    anything attached: logs, metrics, databases, domains. Kubernetes cannot
    filter namespace lists, so the API, the console and a kubectl filtering
    proxy hide them; capsule-proxy is one example, and no proxy is picked.
24. **kubectl.** Chosen 2026-12-12, ADR to write: break-glass only, for `get`, `logs`, `exec` and
    `port-forward`. Auditing every kubectl session is suggested, not decided.
25. **License.** Chosen 2026-12-12, ADR to write: open, and parked.
