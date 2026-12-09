---
status: accepted
summary: While golden-path sign-in is on, the BFF holds the session and the OAuth tokens server-side behind a host-only HttpOnly cookie, reads each Service's Keycloak client secret from its connection Secret, and runs as one pod until the shared session store is on.
date: 2026-12-09
last-verified: 2026-12-09
---

# ADR 0241: The golden-path BFF keeps its session and tokens on the server

Source: [`infra/plans/19-capability-tiers.md` § The Owner-Item Route](../../../../infra/plans/19-capability-tiers.md#the-owner-item-route)

Refines: [Run the BFF on the JVM with the Java agent and a build-time AOT cache](0046-bff-jvm-with-agent-and-aot-cache.md) and [Autoscale on metrics-server first, then KEDA](0047-autoscaling-metrics-server-then-keda.md)

## Context

While `golden-path-signin` is on, the golden-path BFF signs its users in
through the platform's Keycloak. The sign-in is built and passes live in local
([The golden-path sign-in passes live: a signed-in call succeeds and an anonymous call is refused](../../../ideas/0080-the-golden-path-sign-in-passes-live-a-signed-in-call-succeed.md)).
No accepted record decided it, so the [golden-path charter](../CHARTER.md) listed
it as built but not yet a capability. This record decides what is built, for
the BFF's side only.

## Decision

1. **The session and the tokens stay on the server.** The BFF holds the sign-in
   session and the OAuth2 tokens in its own HTTP session. The browser never
   receives an access token, an ID token or a refresh token. The one route the
   kit serves for sign-in state, `/api/whoami`, returns only whether the caller
   is signed in
   ([`WhoamiController.kt`](../../../../templates/kotlin-bff/src/main/kotlin/dev/kore/bff/signin/WhoamiController.kt)).
2. **The browser gets one host-only cookie.** The session cookie is `HttpOnly`,
   `Secure` and `SameSite=Lax`, with no `Domain` attribute, so the browser
   sends it only to the Service's own host
   ([`application.yaml`](../../../../templates/kotlin-bff/src/main/resources/application.yaml)).
3. **Each Service has its own Keycloak client, and the BFF reads its secret from
   a Secret.** The workload chart creates the client `golden-path-<service>` in
   the realm `platform` and writes its secret to the connection Secret
   `<service>-oidc`. The BFF reads that secret into `OIDC_CLIENT_SECRET` by
   reference. No secret is rendered in the chart or committed
   ([`workload.yaml`](../../../../infra/charts/golden-path-workload/templates/workload.yaml)).
4. **The BFF runs as one pod while sign-in is on and the shared session store is
   off.** This is the accepted single-replica exception in
   [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md),
   which refines the two-replica rule of
   [Autoscale on metrics-server first, then KEDA](0047-autoscaling-metrics-server-then-keda.md).
   The condition is the one the
   [shared session store record](0184-the-golden-path-bff-keeps-its-session-in-the-platform-postgresql-database.md)
   sets: the pod count lifts and the in-memory session ends only while
   `golden-path-bff-shared-session` is on.
5. **The realm and the access rule are as built.** The realm is `platform`, the
   realm of
   [Run a Keycloak for the platform organization's operators](../../identity/decisions/0113-run-a-keycloak-for-the-platform-organization-s-operators.md).
   Every route outside the public patterns needs an authenticated session. No
   group, role or per-Service check applies
   ([`SecurityConfiguration.kt`](../../../../templates/kotlin-bff/src/main/kotlin/dev/kore/bff/signin/SecurityConfiguration.kt)).

Not decided here:

- Who may sign in beyond an authenticated account of the platform realm. Sign-in
  for tenant users stays with
  [Give each tenant its own Keycloak with groups mirroring organizations](../../identity/decisions/0040-keycloak-human-identity.md),
  which is still `proposed`.
- Per-Service authorization. No check beyond authentication exists.
- Who owns the per-Service Keycloak client and its secret. Identity and access
  owns Keycloak and the sign-in ([charter](../CHARTER.md)), so this kit asks that
  domain for the decision. The request is not filed yet.
- The shared session store. It is decided by
  [The golden-path BFF keeps its session in the platform PostgreSQL database](0184-the-golden-path-bff-keeps-its-session-in-the-platform-postgresql-database.md).

## Consequences

- The record describes what is built. It changes no code, no flag and no
  environment. `golden-path-signin` stays on in local and off in vps and
  managed-example.
- It supersedes nothing. It refines
  [Run the BFF on the JVM with the Java agent and a build-time AOT cache](0046-bff-jvm-with-agent-and-aot-cache.md)
  and the autoscaling record above, and it cites the two records named in the
  decision.
- The golden-path sign-in capability is decided by this record, so its status is
  `decided`. Local evidence never counts above built
  ([Local proof clears a flag for every non-local environment](../../evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)),
  so the capability becomes proven only after a recorded live run in vps.
- The open questions above need a capability request to Identity and access. This
  record does not answer them.
