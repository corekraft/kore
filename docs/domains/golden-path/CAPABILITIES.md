---
status: active
summary: The capabilities the Golden-path app kit offers, from the static frontend and Kotlin BFF templates to the workload chart's autoscaling and flag reading, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items.
last-verified: 2026-12-09
capabilities:
  [
    {
      id: static-frontend-image,
      title: A static frontend is served in the cluster as a signed image on its BFF's host,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: built with “Serve static frontends in the cluster as signed images” (2026-11-09), before “Live proof gates activation, not merge” put changes behind flags",
      products: [golden-path, ship-an-app],
      items: [],
      decided-by: [45],
      environments: {},
    },
    {
      id: kotlin-bff-runtime,
      title: A Kotlin BFF runs on the GraalVM JVM with the OpenTelemetry agent and starts from a build-time AOT cache,
      status: decided,
      flag: none,
      flag-reason: "A template change: its image is published dark and deploys only through a lock bump with its own safety pattern (“Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts”)",
      products: [golden-path, ship-an-app],
      items: [],
      decided-by: [46, 144],
      environments: {},
    },
    {
      id: workload-autoscaling,
      title: A golden-path workload scales on CPU with at least two replicas and a disruption budget,
      status: decided,
      flag: autoscaling-defaults,
      products: [golden-path, ship-an-app],
      items: [],
      decided-by: [47],
      environments:
        {
          local: "idea 0045 outcome, live run on #1109; idea 0076 outcome, live run on #1114",
        },
    },
    {
      id: golden-path-sign-in,
      title: A golden-path BFF signs its users in through the platform's Keycloak and keeps its session and tokens on the server,
      status: decided,
      flag: golden-path-signin,
      products: [golden-path, ship-an-app],
      items: [],
      decided-by: [241],
      environments: { local: "idea 0080 outcome, live run on #1747" },
    },
    {
      id: signed-in-bff-scales,
      title: A signed-in BFF scales out like any other,
      status: decided,
      flag: golden-path-signin,
      products: [golden-path, ship-an-app],
      items: [1841],
      decided-by: [47],
      environments: {},
    },
    {
      id: app-flag-reading,
      title: A golden-path service mounts its flag state and its BFF and frontend read it,
      status: decided,
      flag: app-delivery,
      products: [golden-path, app-flags, ship-an-app],
      items: [1572, 1573, 2494],
      decided-by: [77],
      environments: {},
    },
  ]
---

# Golden-path app kit capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## static-frontend-image

Each frontend release is an image built from a pinned static-server base with
the build inside it, signed and deployed by digest, and served by the Gateway
at `/` on its service's host, beside its BFF at `/api`.

- **Decided by** [Serve static frontends in the cluster as signed images](decisions/0045-static-frontends-as-signed-images.md)
  (accepted).
- **Flag:** none. It is older than flags: the template and its chart predate
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md).
- **Products:** Golden-path app kit; Ship an app from push to flag-on, whose app
  carries a frontend.
- **Items:** none open. The escape hatch [Serve static frontends in the cluster as signed images](decisions/0045-static-frontends-as-signed-images.md) allows, a frontend hosted
  outside the cluster, is the request #2621.
- **Environments:** none activated.

## kotlin-bff-runtime

The Kotlin BFF template builds with Jib onto the pinned OL9 GraalVM JDK base,
runs as a JVM with the OpenTelemetry Java agent, and starts from Spring AOT and
a JDK AOT cache trained at build time with no secret present.

- **Decided by** [Run the BFF on the JVM with the Java agent and a build-time AOT cache](decisions/0046-bff-jvm-with-agent-and-aot-cache.md)
  and [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](decisions/0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md),
  which moves the base to OL9 (both accepted).
- **Flag:** none. The template image is published as a dark launch; a
  deployment reads its digest only through a lock bump, a separate
  cluster-facing change with its own safety pattern ([Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](decisions/0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md)).
- **Products:** Golden-path app kit; Ship an app from push to flag-on.
- **Items:** none. #1144 (a first endpoint and its OpenAPI file) and #1145
  (Microcks contract tests) are paused and rest on spec #1131, not on these
  ADRs.
- **Environments:** none activated.

## workload-autoscaling

metrics-server is a catalog release, and the workload chart gives each
Deployment a CPU HorizontalPodAutoscaler of at least two replicas, leaving the
replica count to the autoscaler.

- **Decided by** [Autoscale on metrics-server first, then KEDA](decisions/0047-autoscaling-metrics-server-then-keda.md)
  (accepted).
- **Flag:** `autoscaling-defaults`, on in local.
- **Products:** Golden-path app kit; Ship an app from push to flag-on.
- **Items:** none open. KEDA scaling on request rate, which [Autoscale on metrics-server first, then KEDA](decisions/0047-autoscaling-metrics-server-then-keda.md) decides
  comes after, is the request #2620.
- **Environments:** local, from idea 0045's outcome (the reference workload
  scaled 2 to 5 to 2, #1109) and idea 0076's (the golden-path BFF scaled out
  and back and kept its p95, #1114).

## golden-path-sign-in

While `golden-path-signin` is on, the golden-path BFF signs its users in through
the platform's Keycloak. The session and the OAuth2 tokens stay in the BFF; the
browser gets one host-only, `HttpOnly`, `SameSite` cookie and no token. Each
Service has its own Keycloak client, whose secret the BFF reads from its
connection Secret, and the BFF runs as one pod while the shared session store is
off.

- **Decided by** [The golden-path BFF keeps its session and tokens on the server](decisions/0241-the-golden-path-bff-keeps-its-session-and-tokens-on-the-server.md)
  (accepted), which refines the BFF's JVM and autoscaling records and names the
  single-pod exception in [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md).
- **Flag:** `golden-path-signin`, on in local and off in vps and
  managed-example.
- **Products:** Golden-path app kit; Ship an app from push to flag-on.
- **Items:** none open. Who may sign in beyond an authenticated platform
  account, per-Service authorization and the owner of the per-Service client are
  not decided; the decision names them.
- **Environments:** local, from the outcome of [The golden-path sign-in passes live: a signed-in call succeeds and an anonymous call is refused](../../ideas/0080-the-golden-path-sign-in-passes-live-a-signed-in-call-succeed.md)
  (the sign-in passes live in the live run of [Prove the golden-path sign-in live on a delivered Service](https://github.com/corekraft/kore/issues/1747)).
  Local evidence does not count above built, so the capability is not
  proven until a live run in vps is recorded.

## signed-in-bff-scales

While `golden-path-signin` is on, the BFF keeps its session in memory, so it
runs as one pod with no autoscaler (#1837). This capability keeps the session
in a shared store so the signed-in BFF scales as [Autoscale on metrics-server first, then KEDA](decisions/0047-autoscaling-metrics-server-then-keda.md) decides every BFF
does.

- **Decided by** [Autoscale on metrics-server first, then KEDA](decisions/0047-autoscaling-metrics-server-then-keda.md)
  (accepted): BFFs scale horizontally with at least two replicas. The store is
  decided by [The golden-path BFF keeps its session in the platform PostgreSQL database](decisions/0184-the-golden-path-bff-keeps-its-session-in-the-platform-postgresql-database.md)
  (accepted); [feat(templates): keep the golden-path BFF session in a shared store so the signed-in BFF scales](https://github.com/corekraft/kore/issues/1841) ships it behind its flag.
- **Flag:** `golden-path-bff-shared-session` (requires `golden-path-signin`, off in every overlay), which #1841 ships behind. It turns on only once the locked kotlin-bff image contains the session store.
- **Products:** Golden-path app kit; Ship an app from push to flag-on.
- **Items:** #1841.
- **Environments:** none activated.

## app-flag-reading

The workload chart mounts the service's flag state as the directory
`/etc/kore/flags`, the Kotlin BFF template reads `flags.json` from it, and the
static frontend template reads its flags through an endpoint its BFF serves.
Anything missing, malformed or unknown reads as off.

- **Decided by** [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md)'s refinement of 2026-11-23
  ([Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#refinement-2026-11-23-an-app-flag-is-proven-by-platform-evidence),
  accepted): an app flag's state is held in git and rendered into a file the
  app mounts. App flags holds the state (its capability `app-flag-state`).
- **Flag:** `app-delivery`, which the mount ships behind.
- **Products:** Golden-path app kit; App flags, which requested the mount;
  Ship an app from push to flag-on.
- **Items:** #2494 (the mount, a request from App flags), #1572 (the BFF
  reader) and #1573 (the frontend reader).
- **Environments:** none activated.

## Not yet a capability

These are built or requested, but no accepted ADR or closed decision issue
decides them, so they enter this list only once one does ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29):

- **The safety defaults** (`golden-path-safety-defaults`): rest on [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md),
  accepted 2026-12-02.
- **The service identity** (`golden-path-service-identity`, #1551): no ADR.
- **The migration hook** and the shadow migration hook Database change safety
  requests (#2506): rest on [App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md), still `proposed`; Database change safety
  owns the capability, and this kit renders it.
