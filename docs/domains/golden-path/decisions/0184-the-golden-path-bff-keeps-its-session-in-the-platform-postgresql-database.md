---
status: accepted
summary: The signed-in golden-path BFF keeps its sessions in Spring Session JDBC on a database the platform PostgreSQL API claims per Service, not in Redis or Valkey, behind golden-path-bff-shared-session, so it can scale past one replica.
date: 2026-11-23
last-verified: 2026-11-23
---

# ADR 0184: The golden-path BFF keeps its session in the platform PostgreSQL database

Source: [issue 1841](https://github.com/corekraft/kore/issues/1841), for [`infra/plans/15-next-horizon.md` § Step 7](../../../../infra/plans/15-next-horizon.md)

Refines: [Run the BFF on the JVM with the Java agent and a build-time AOT cache](0046-bff-jvm-with-agent-and-aot-cache.md) (the BFF template's image and training run are unchanged, and `application.yaml` still holds no private value), and [Implement local data services with SeaweedFS, Strimzi, FerretDB, and Valkey](../../data-services/decisions/0049-data-store-implementations.md) (it names Valkey for the key-value store, which this decision does not need).

## Context

While `golden-path-signin` is on, the BFF holds its sign-in session and the
OAuth2 authorization request in memory. A callback that lands on another replica
finds neither and ends at `/login?error`. Issue 1837 therefore ran the signed-in
BFF as one pod with no autoscaler, so it had no high availability and did not
scale out. The session has to live where every replica can read it.

Two stores were open: Spring Session JDBC on the platform PostgreSQL API, or
Redis (Valkey).

## Decision

- **Behind `golden-path-bff-shared-session`, off in every overlay.** The flag
  requires `golden-path-signin`. The golden-path ApplicationSet passes the chart
  `bffSharedSession=true` only while the flag is on. Off, the workload renders
  what main renders: one signed-in BFF replica with the single-replica label,
  in-memory sessions and no claim. The flag turns on only once the locked
  kotlin-bff image contains the session store, and a live outcome is recorded.
- **Spring Session JDBC on a database the platform PostgreSQL API claims.** The
  PostgreSQL API ([Expose PostgreSQL as a namespaced Crossplane platform API](../../data-services/decisions/0008-crossplane-postgresql-platform-api.md),
  [Scope PostgreSQL API permissions, status, and retained-data discovery](../../data-services/decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md)) is built
  and installed, and Keycloak and Backstage already claim a database through it;
  Backstage keeps its sessions' server state in its claim the same way.
- **Not Redis or Valkey.** Valkey ([Implement local data services with SeaweedFS, Strimzi, FerretDB, and Valkey](../../data-services/decisions/0049-data-store-implementations.md))
  is only named: no chart, image, catalog entry, readiness check or platform API
  exists, and its operator or chart is unchosen. It would add a second kind of
  stateful service for one template. Upstream Redis would need its own exception
  ADR. A session is rebuilt by signing in again, so the store needs no cache speed
  beyond a small PostgreSQL.
- **The workload chart claims one `PostgreSQLInstance` per signed-in Service, only
  while `signin.enabled` and `golden-path-bff-shared-session` are on.** It follows
  `platform-backstage/templates/database.yaml`:
  `serviceClass: standard`, `retentionPolicy: Delete`, a small `storageSize` and
  the `compatibilityVersion` as chart values. The claim is `<service>-db`, with
  the connection output `<service>-db-connection` and the Secret `<service>-db-app`
  that the composition's cluster owns. The BFF reads the connection output (host,
  port, database, sslmode, username) and the password by reference into the
  standard `SPRING_DATASOURCE_*` variables; nothing private is rendered or
  committed. With the flag off, or sign-in off, the render is byte-identical to main.
- **Sessions are not retained data.** A lost session is rebuilt by signing in
  again, so the claim is not retained, no recovery objective is needed, and the
  claim deletes with the release. The platform storage classes `kore-standard` and
  `kore-retained` are what the API uses underneath; the claim itself goes through
  the PostgreSQL API, not through `platform-storage` directly.
- **The datasource exists only while the chart turns the store on.** The template
  excludes Spring Boot's `DataSourceAutoConfiguration` and builds the one connection
  pool in a configuration that matches only when sign-in is on and the chart sets
  `GOLDEN_PATH_BFF_SHARED_SESSION=true`, which it does only while
  `golden-path-bff-shared-session` is on. Otherwise the sessions stay in memory:
  no database, no JDBC session, and the AOT training and verify runs
  (`-Dspring.context.exit=onRefresh`, no database) still refresh the context and
  the AOT cache stays valid. With the store on, a missing datasource variable
  refuses to start and names the variable and the flag. So the image that carries
  this store does not need the flag on to start: with the flag off it signs in on
  one replica with in-memory sessions.
- **Schema creation is safe when replicas start together.** Spring Session's own
  script is a plain `CREATE TABLE`, which fails on the second start and when two
  replicas race. The template runs an idempotent copy (`IF NOT EXISTS`) in one
  transaction that first takes a PostgreSQL advisory lock, so replicas take turns.
  A test compares the copy with the pinned release's script, and a race of eight
  simultaneous creations passed against PostgreSQL 17.
- **Timeout and cleanup are set.** A session lasts 30 minutes from its last
  request, matching the platform realm's SSO idle time, and each replica deletes
  expired rows every five minutes. The database is left out of `/actuator/health`,
  so a database blip does not make liveness restart every replica.
- **The one-replica rule lifts only while the flag is on.** While
  `golden-path-bff-shared-session` is on, the `$singleBff` condition is off in
  `workload.yaml`, so the signed-in BFF autoscales like the frontend, the
  `minReplicas >= 2` guard applies to it again, and the label
  `platform.kore.dev/single-replica: sign-in-bff` is not written. With the flag
  off, the label, the one-replica render and the workload-defaults exemption that
  reads the label stay as main has them ([Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md) refinement).

## Consequences

- The signed-in BFF can run two or more replicas while
  `golden-path-bff-shared-session` is on. That claim is not ticked until
  `npm run test:live:golden-path-load` and `npm run test:live:golden-path-signin`
  pass with sign-in on, the flag on and two or more BFF replicas, and the outcome
  is recorded on issue 1841.
- `golden-path-signin` is off in `managed-example` and `vps`, and on in the
  `local` overlay (`infra/environments/local/environment.yaml`), which main already
  sets. `golden-path-bff-shared-session` is off in every overlay, so the local
  overlay still renders main's signed-in chart: one BFF replica, in-memory
  sessions and no claim. Turning the flag on in any overlay remains a separate
  step after a recorded live outcome, with a locked kotlin-bff image that contains
  the session store.
- Each signed-in Service gets one small PostgreSQL cluster, which costs memory and
  start time; the golden-path namespace carries the claim.
- The session cookie is named `SESSION` (Spring Session's default) instead of
  `JSESSIONID`; its attributes are unchanged and the checks that read cookies do
  not depend on the name.
- A session still dies with its database. Deleting the Service deletes the claim.
- A later move to Valkey is a swap of the template's session dependency and the
  chart's claim; it needs the Valkey component first.

## Refinement: one claim for each database entry

Dated 2026-12-07. The workload chart renders one `PostgreSQLInstance` for each
entry of its `databases` value. Nothing passes the value yet, so the default
render is unchanged. Each claim is named after its entry. Its connection Secret
is `<name>-connection`, its owner Secret is `<name>-app`, and it carries the
annotation `argocd.argoproj.io/sync-options: Prune=false,Delete=false`, so a
sync never prunes it.

The entry named `<service>-db` is the primary. Its variables reach the BFF
whether sign-in is on or off. While the shared session is on, it
replaces the session claim. Any other entry, such as `<service>-db-reports`,
gets a claim and no BFF variable. The chart refuses an entry name that is
neither the primary nor under it, a name over 50 characters, and a name listed
twice, so a claim cannot take another object's name.

"Sessions are not retained data" holds only for the session claim that renders
when no entry is the primary. An entry's claim keeps the `retentionPolicy` the
entry declares.

Removing the primary entry while sign-in and the shared session are on is a
hazard the chart cannot see. The session claim then takes the same name with
retention `Delete` and no sync annotation, so a sync rewrites the retained claim
and deleting the Service deletes its data. The producer of `databases` must
refuse to remove a primary entry once it has been applied. That refusal belongs
to the change that passes the value, not to this chart.

Delivery passes the value while `golden-path-databases` is on, dated
2026-12-07. Before a change applies, Kore renders each record's entries with the
workload chart and refuses an entry the chart does not accept. While sign-in and
the shared session are on, Kore also refuses an upgrade of the delivery release
that no longer passes an applied primary entry. Turning
`golden-path-databases` off counts as such a removal.

One point is open for the live run. The composition picks the storage class from
`retentionPolicy`, and Kubernetes does not let a volume claim change its storage
class. So a `Retain` entry over an existing session claim leaves the volume on
`kore-standard`, whose reclaim policy is `Delete`, while the claim says
`Retain`. What CloudNativePG does with the changed cluster is not proven. The
live run must show it before `golden-path-databases` turns on for a Service
that has a session store.
