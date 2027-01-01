---
status: active
summary: The Golden-path app kit is the shape every service starts from, a static frontend and a Kotlin BFF on one host, built from two templates and run by one workload chart that scales the BFF and mounts its flags; it never delivers, admits or names a service.
last-verified: 2026-12-09
owns:
  [
    "docs/domains/golden-path/**",
    "templates/kotlin-bff/**",
    "templates/static-frontend/**",
    "infra/charts/golden-path-workload/Chart.yaml",
    "infra/charts/golden-path-workload/values.yaml",
    "infra/charts/golden-path-workload/values.schema.json",
    "infra/charts/golden-path-workload/templates/workload.yaml",
    "infra/charts/golden-path-workload/templates/migration.yaml",
    "infra/environments/*/values/metrics-server.yaml",
    "infra/environments/*/values/mirror/metrics-server.yaml",
    "tools/kore/src/platform/golden-path-autoscaler*",
    "tools/kore/src/platform/golden-path-scale-check*",
    "tools/kore/src/platform/golden-path-quiet-host*",
    "tools/kore/src/platform/golden-path-reach*",
    "tools/kore/src/platform/golden-path-routes*",
    "tools/kore/src/platform/golden-path-rollout*",
    "tools/kore/src/platform/golden-path-load*",
    "tools/kore/src/platform/golden-path-signin*",
    "tools/kore/src/platform/golden-path-token*",
    "tools/kore/src/platform/metrics-server-ownership*",
    "tools/kore/src/platform/helm-autoscaling.spec.ts",
    "tools/kore/src/testing/golden-path-signin-target*",
    "tools/kore/src/testing/signin-program*",
    "tools/kore/src/testing/signin-token-*",
    "tools/kore/src/config/kotlin-bff-template.spec.ts",
    "tools/kore/src/config/golden-path-signin-template.spec.ts",
    "tools/kore/integration/config/static-template.spec.ts",
    "tools/kore/integration/config/autoscaling-flag.spec.ts",
    "tools/kore/integration/config/golden-path-workload-autoscaling.spec.ts",
    "tools/kore/integration/config/golden-path-migration-chart.spec.ts",
    "tools/kore/integration/config/golden-path-release-repository-chart.spec.ts",
    "tools/kore/integration/config/golden-path-workload-pull-secret.spec.ts",
    "tools/kore/integration/config/golden-path-shadow-migration-chart.spec.ts",
    "tools/kore/integration/config/golden-path-safety-defaults-chart.spec.ts",
    "tools/kore/integration/config/golden-path-image-digest-chart.spec.ts",
    "tools/kore/integration/config/golden-path-service-identity-chart.spec.ts",
    "tools/kore/integration/config/golden-path-projected-token-chart*.spec.ts",
    "tools/kore/integration/config/golden-path-signin-*",
    "tools/kore/integration/config/golden-path-bff-ca-chart.spec.ts",
    "tools/kore/integration/config/golden-path-bff-shared-session-chart.spec.ts",
    "tools/kore/integration/config/golden-path-databases-chart.spec.ts",
    "tools/kore/integration/config/golden-path-single-replica-label-chart.spec.ts",
    "tools/kore/integration/config/fixtures/golden-path-workload-default.golden.yaml",
    "tools/kore/integration/config/fixtures/golden-path-workload-image-digest-env.golden.yaml",
    "tools/kore/integration/config/fixtures/golden-path-workload-migration.golden.yaml",
    "tools/kore/integration/config/fixtures/golden-path-workload-release-*",
    "tools/kore/integration/config/fixtures/golden-path-workload-safety-defaults.golden.yaml",
    "tools/*/integration/contracts/golden-path/**",
  ]
---

# Golden-path app kit

Every service starts from the same shape: a static frontend and a small Kotlin
backend for frontend (BFF) on one host, with its data behind platform APIs. The
Golden-path app kit is that shape. It holds the two templates a service's
repository is made from, and the workload chart that runs what they build: the
frontend and BFF Deployments, how they scale, and the files they mount. A team
may leave the shape, but the escape hatch is recorded
([vision, The Golden Path](https://github.com/corekraft/kore-vision/blob/main/docs/vision.md#the-golden-path-frontend-bff-data)).

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **A static frontend served as a signed image** (capability
  `static-frontend-image`). The static frontend template builds into a pinned
  static-server image, signed and deployed by digest like any workload, served
  at `/` on the service's host with its BFF at `/api`, so both share one origin
  ([Serve static frontends in the cluster as signed images](decisions/0045-static-frontends-as-signed-images.md)).
- **A Kotlin BFF that starts fast with tracing built in** (capability
  `kotlin-bff-runtime`). The Kotlin BFF template builds with Jib onto the
  pinned OL9 GraalVM JDK base, runs as a JVM with the OpenTelemetry Java agent,
  and starts from Spring AOT and a JDK AOT cache trained at build time with no
  secret present
  ([Run the BFF on the JVM with the Java agent and a build-time AOT cache](decisions/0046-bff-jvm-with-agent-and-aot-cache.md),
  [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](decisions/0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md)).
- **A golden-path sign-in** (capability `golden-path-sign-in`, behind
  `golden-path-signin`). The BFF signs its users in through the platform's
  Keycloak; the session and the tokens stay on the server, behind one host-only
  cookie, and each Service has its own Keycloak client
  ([The golden-path BFF keeps its session and tokens on the server](decisions/0241-the-golden-path-bff-keeps-its-session-and-tokens-on-the-server.md)).
- **Autoscaling defaults** (capability `workload-autoscaling`). metrics-server
  is a catalog release, and the workload chart gives each Deployment a CPU
  HorizontalPodAutoscaler of at least two replicas,
  with no replica count of its own, behind `autoscaling-defaults`
  ([Autoscale on metrics-server first, then KEDA](decisions/0047-autoscaling-metrics-server-then-keda.md)).
- **A signed-in BFF that scales** (capability `signed-in-bff-scales`, #1841).
  While sign-in is on, the BFF runs as one pod because its session is in
  memory (#1837); a shared session store brings it back under the autoscaler,
  and [The golden-path BFF keeps its session in the platform PostgreSQL database](decisions/0184-the-golden-path-bff-keeps-its-session-in-the-platform-postgresql-database.md)
  decides that store.
- **A BFF and a frontend that read their flags** (capability
  `app-flag-reading`). The workload chart mounts the service's flag state at
  `/etc/kore/flags` (#2494), the BFF reads it (#1572) and the frontend reads it
  through its BFF (#1573), behind `app-delivery`.
- **Built but not yet a capability**:
  the safety defaults behind `golden-path-safety-defaults` ([Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md), accepted
  2026-12-02; they include the PodDisruptionBudget),
  the per-service ServiceAccount behind `golden-path-service-identity` (#1551),
  and the migration hook the chart renders for Database change safety ([App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md),
  `proposed`; #2506 adds the shadow hook),
  and the projected ServiceAccount token, an opt-in `projectedToken` value that
  mounts one audience's token into the BFF ([Golden-path app kit: a projected token with its own audience in the workload chart](https://github.com/corekraft/kore/issues/8547)).
  No service sets the value, so every render is unchanged. See
  [capabilities](CAPABILITIES.md#not-yet-a-capability).

## What it does not offer

- **Scaling on request rate.** The kit does not offer it today; it would come
  as the filed capability request #2620, whose KEDA release [Autoscale on metrics-server first, then KEDA](decisions/0047-autoscaling-metrics-server-then-keda.md) says
  needs its own ADR.
- **A frontend hosted outside the cluster.** The kit does not offer it today;
  [Serve static frontends in the cluster as signed images](decisions/0045-static-frontends-as-signed-images.md)'s escape hatch, a frontend on GitHub Pages or object storage with
  its BFF at `api.<service host>`, would come as the filed capability request
  #2621.
- **Scale to zero.** BFFs keep their minimum replicas, so no request fails on
  a cold pod; this restates
  [Autoscale on metrics-server first, then KEDA](decisions/0047-autoscaling-metrics-server-then-keda.md#decision)
  ("No scale to zero by default").
- **A native-image BFF on the golden path.** A service may build one only as a
  recorded exception, with the OpenTelemetry Spring Boot starter in place of
  the agent; this restates
  [Run the BFF on the JVM with the Java agent and a build-time AOT cache](decisions/0046-bff-jvm-with-agent-and-aot-cache.md#decision).
- **A BFF endpoint and its contract tests.** The kit does not offer them
  today; they would come as the filed capability requests #1144 (a first
  endpoint and its OpenAPI file) and #1145 (Microcks contract tests), both
  `paused` under spec #1131.

## Next to other domains

- **App release pipeline** delivers each service through the
  `golden-path-delivery` ApplicationSet, which sets this chart's values
  (`autoscaling.enabled`, `signin`, `safetyDefaults`, `serviceIdentity`) from
  the platform's flags. It owns that chart and its args; this kit owns what the
  values render.
- **App flags** holds each app's flag state and requested the mount (#2494).
  This kit mounts and reads the state; it never writes it.
- **Name serving** owns the routes to a service,
  `golden-path-workload/templates/ingress.yaml` included. This kit owns the
  rest of the chart.
- **Images** owns signing, admission and the template image lock and policy
  ([Trust images by release-automation signature, not by registry](../images/decisions/0005-release-automation-signed-image-trust.md), [Application runtime images are distroless; builder stages can be anything](../images/decisions/0116-application-runtime-images-are-distroless-builder-stages-can-be-anything.md), [Namespaces delivered from git are enrolled in image admission by their creator](../images/decisions/0181-namespaces-delivered-from-git-are-enrolled-in-image-admission-by-their-creator.md)); the `golden-path-template-admission` flag is
  Images'. This kit builds the images it signs.
- **Database change safety** owns migrations ([App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)); this kit's chart
  renders the hook it decides (#2506).
- **Identity and access** owns Keycloak and the sign-in itself ([Give each tenant its own Keycloak with groups mirroring organizations](../identity/decisions/0040-keycloak-human-identity.md), [Run a Keycloak for the platform organization's operators](../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md));
  the kit's BFF uses it. The Backstage sign-in check
  (`signin-check.live.spec.ts`, [Run a Keycloak for the platform organization's operators](../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md)) stays Identity's.
- **Telemetry** owns the pipeline the BFF's agent sends to
  ([Run the BFF on the JVM with the Java agent and a build-time AOT cache](decisions/0046-bff-jvm-with-agent-and-aot-cache.md));
  the kit owns the agent in the image.
- **Data services** owns the database a BFF claims ([Reference app database access and schema migration](../data-services/decisions/0024-reference-app-database-access.md)).
- **Ship an app from push to flag-on** proves the kit end to end (#1580 in
  local, #1534 on vps).

## Invariants

- **The BFF's replica count has one owner.** While autoscaling is on, the
  chart leaves the replica count out and the HorizontalPodAutoscaler alone
  sets it, so Helm and Argo CD never fight it
  ([Autoscale on metrics-server first, then KEDA](decisions/0047-autoscaling-metrics-server-then-keda.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **One metrics-server.** An environment whose provider already runs one
  disables the catalog release in its overlay
  ([Autoscale on metrics-server first, then KEDA](decisions/0047-autoscaling-metrics-server-then-keda.md#decision)).
- **At least two BFF replicas when autoscaling, and never zero**
  ([Autoscale on metrics-server first, then KEDA](decisions/0047-autoscaling-metrics-server-then-keda.md#decision)).
- **Every BFF carries the OpenTelemetry agent,** pinned by version and
  checksum, and runs as a JVM
  ([Run the BFF on the JVM with the Java agent and a build-time AOT cache](decisions/0046-bff-jvm-with-agent-and-aot-cache.md#decision)).
- **No secret reaches the AOT cache.** The training run has no secret, so the
  cache holds none
  ([Run the BFF on the JVM with the Java agent and a build-time AOT cache](decisions/0046-bff-jvm-with-agent-and-aot-cache.md#consequences);
  [AGENTS.md](../../principles/platform/README.md), Secrets live only in the secrets store).
- **Frontends and BFFs deploy by signed digest,** never by tag
  ([Serve static frontends in the cluster as signed images](decisions/0045-static-frontends-as-signed-images.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Deploy often from one trusted release).
- **Pinned bases.** The static-server and the OL9 GraalVM JDK bases are pinned
  by digest
  ([Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](decisions/0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Pin everything).
- **Provider-neutral.** The templates and the workload know nothing of k3d or
  a cloud; environments carry provider specifics
  ([Platform principles](../../principles/platform/README.md), Applications use
  open standards).
- **Dark until proven.** A change to what the chart renders ships behind a
  flag that turns on only through `harness flag activate` after a recorded
  live run ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them.

- `templates/kotlin-bff/**` and `templates/static-frontend/**`: the two
  templates, with their specs `kotlin-bff-template.spec.ts` and
  `static-template.spec.ts`.
- The `golden-path-workload` chart except `templates/ingress.yaml`, which Name
  serving owns, and `templates/certificate.yaml`, which Names and certificates
  owns, with its chart specs and golden files.
- The metrics-server overlay values and `metrics-server-ownership*`, the
  autoscaling flag spec and `helm-autoscaling.spec.ts`.
- The golden-path load and scale check (`golden-path-autoscaler*`,
  `-scale-check*`, `-quiet-host*`, `-reach*`, `-routes*`, `-load*`) and the
  sign-in live checks (`golden-path-signin*`, `golden-path-token*`, and the
  `signin-program*` and `signin-token-*` programs in
  `tools/kore/src/testing/`), as the context map places them.
- The rollout drill `golden-path-rollout*`, which checks that a golden-path
  Deployment rolls out under the safety defaults this chart renders ([Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md),
  accepted 2026-12-02).
- `tools/*/integration/contracts/golden-path/**`: the contract tests this
  domain writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed: the `golden-path-delivery*` and `golden-path-args*` modules and
  the delivery chart (App release pipeline); `golden-path-k3s-restart*` ([Rollback goes through the release owner and host maintenance never drains](../platform-releases/decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md),
  Platform releases); `signin-check*` in `tools/kore/src/testing/`, the
  Backstage sign-in check ([Run a Backstage and an Argo CD for the platform organization's operators](../portal/decisions/0111-run-a-backstage-and-an-argo-cd-for-the-platform-organization-s-operators.md) and [Run a Keycloak for the platform organization's operators](../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md), Identity and access);
  `golden-path-feasibility*` ([Rollout feasibility and container smoke before live contact](../cli/decisions/0036-rollout-feasibility-and-container-smoke.md), the Kore
  CLI's feasibility check); `route-load*`, shared with Name serving's ingress
  measurement; the enrolment, service-records and template image specs
  (Images, App release pipeline); `apps/reference/**`, the reference app,
  whose database access is Data services' ([Reference app database access and schema migration](../data-services/decisions/0024-reference-app-database-access.md)).

## Capability requests

The kit files requests against:

- **App flags:** #1571, the flag state #1572 reads.
- **Identity and access:** the sign-in the BFF uses (#1841 changes only the
  kit's session), and three questions left open by [The golden-path BFF keeps its session and tokens on the server](decisions/0241-the-golden-path-bff-keeps-its-session-and-tokens-on-the-server.md)
  leaves open: who may sign in beyond an authenticated platform account,
  per-Service authorization, and who owns the per-Service Keycloak client. Not
  filed yet.
- **Telemetry:** the pipeline the BFF's agent sends to ([Run the BFF on the JVM with the Java agent and a build-time AOT cache](decisions/0046-bff-jvm-with-agent-and-aot-cache.md)).

Requests filed against the kit: #2494 (App flags), #2506 (Database change
safety), and the kit's own #2620, #2621 and #2622, found while drafting this
charter.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Serve static frontends in the cluster as signed images](decisions/0045-static-frontends-as-signed-images.md),
[Run the BFF on the JVM with the Java agent and a build-time AOT cache](decisions/0046-bff-jvm-with-agent-and-aot-cache.md),
[Autoscale on metrics-server first, then KEDA](decisions/0047-autoscaling-metrics-server-then-keda.md) and
[Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](decisions/0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md),
[The golden-path BFF keeps its session in the platform PostgreSQL database](decisions/0184-the-golden-path-bff-keeps-its-session-in-the-platform-postgresql-database.md)
and [The golden-path BFF keeps its session and tokens on the server](decisions/0241-the-golden-path-bff-keeps-its-session-and-tokens-on-the-server.md),
all `accepted`. They move into `decisions/` here with #2435.
