---
status: active
summary: The capabilities the Golden-path app kit offers, from the static frontend and Kotlin BFF templates to the workload chart's autoscaling and flag reading, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items.
last-verified: 2026-11-30
capabilities:
  [
    {
      id: static-frontend-image,
      title: A static frontend is served in the cluster as a signed image on its BFF's host,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: built with ADR 0045 (2026-11-09), before ADR 0077 put changes behind flags",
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
      flag-reason: "A template change: its image is published dark and deploys only through a lock bump with its own safety pattern (ADR 0144)",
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
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## static-frontend-image

Each frontend release is an image built from a pinned static-server base with
the build inside it, signed and deployed by digest, and served by the Gateway
at `/` on its service's host, beside its BFF at `/api`.

- **Decided by** [ADR 0045](decisions/0045-static-frontends-as-signed-images.md)
  (accepted).
- **Flag:** none. It is older than flags: the template and its chart predate
  [ADR 0077](../../decisions/0077-live-proof-gates-activation-not-merge.md).
- **Products:** Golden-path app kit; Ship an app from push to flag-on, whose app
  carries a frontend.
- **Items:** none open. The escape hatch ADR 0045 allows, a frontend hosted
  outside the cluster, is the request #2621.
- **Environments:** none activated.

## kotlin-bff-runtime

The Kotlin BFF template builds with Jib onto the pinned OL9 GraalVM JDK base,
runs as a JVM with the OpenTelemetry Java agent, and starts from Spring AOT and
a JDK AOT cache trained at build time with no secret present.

- **Decided by** [ADR 0046](decisions/0046-bff-jvm-with-agent-and-aot-cache.md)
  and [ADR 0144](decisions/0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md),
  which moves the base to OL9 (both accepted).
- **Flag:** none. The template image is published as a dark launch; a
  deployment reads its digest only through a lock bump, a separate
  cluster-facing change with its own safety pattern (ADR 0144).
- **Products:** Golden-path app kit; Ship an app from push to flag-on.
- **Items:** none. #1144 (a first endpoint and its OpenAPI file) and #1145
  (Microcks contract tests) are paused and rest on spec #1131, not on these
  ADRs.
- **Environments:** none activated.

## workload-autoscaling

metrics-server is a catalog release, and the workload chart gives each
Deployment a CPU HorizontalPodAutoscaler of at least two replicas, leaving the
replica count to the autoscaler.

- **Decided by** [ADR 0047](decisions/0047-autoscaling-metrics-server-then-keda.md)
  (accepted).
- **Flag:** `autoscaling-defaults`, on in local.
- **Products:** Golden-path app kit; Ship an app from push to flag-on.
- **Items:** none open. KEDA scaling on request rate, which ADR 0047 decides
  comes after, is the request #2620.
- **Environments:** local, from idea 0045's outcome (the reference workload
  scaled 2 to 5 to 2, #1109) and idea 0076's (the golden-path BFF scaled out
  and back and kept its p95, #1114).

## signed-in-bff-scales

While `golden-path-signin` is on, the BFF keeps its session in memory, so it
runs as one pod with no autoscaler (#1837). This capability keeps the session
in a shared store so the signed-in BFF scales as ADR 0047 decides every BFF
does.

- **Decided by** [ADR 0047](decisions/0047-autoscaling-metrics-server-then-keda.md)
  (accepted): BFFs scale horizontally with at least two replicas. #1841 records
  the store it chooses in its own ADR.
- **Flag:** `golden-path-bff-shared-session` (requires `golden-path-signin`, off in every overlay), which #1841 ships behind. It turns on only once the locked kotlin-bff image contains the session store.
- **Products:** Golden-path app kit; Ship an app from push to flag-on.
- **Items:** #1841.
- **Environments:** none activated.

## app-flag-reading

The workload chart mounts the service's flag state as the directory
`/etc/kore/flags`, the Kotlin BFF template reads `flags.json` from it, and the
static frontend template reads its flags through an endpoint its BFF serves.
Anything missing, malformed or unknown reads as off.

- **Decided by** ADR 0077's refinement of 2026-11-23
  ([ADR 0077](../../decisions/0077-live-proof-gates-activation-not-merge.md#refinement-2026-11-23-an-app-flag-is-proven-by-platform-evidence),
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
decides them, so they enter this list only once one does (ADR 0193,
Refinements of 2026-11-29):

- **The golden-path sign-in** (`golden-path-signin`, on in local, idea 0080).
  #2622 records it as an ADR.
- **The safety defaults** (`golden-path-safety-defaults`): rest on ADR 0154,
  accepted 2026-12-02.
- **The service identity** (`golden-path-service-identity`, #1551): no ADR.
- **The migration hook** and the shadow migration hook Database change safety
  requests (#2506): rest on ADR 0171, still `proposed`; Database change safety
  owns the capability, and this kit renders it.
